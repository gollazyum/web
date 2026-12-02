"use client";

import type { CityView } from "@/lib/city-view";
import "mapbox-gl/dist/mapbox-gl.css";
import mapboxgl from "mapbox-gl";
import { useEffect, useRef } from "react";
import { circleRing, clusterParts, clusterPins } from "@/lib/map-pins";
import { haversine, VIBES, zonesGeoJSON, type City, type VibeKey } from "@/data/neighborhoodVibes";
import { STATION_MAX_M } from "@/lib/map-decide";

// Mapbox 지도 본체. MapPanel이 지도를 실제로 띄울 때만 next/dynamic(ssr: false)으로 불러온다 (지도 로드 = Mapbox 과금 단위).
// 한 번 만든 지도는 그대로 두고, 핀·선택만 바꾼다 (필터를 바꿔도 지도를 다시 만들지 않는다).
// 오른쪽 아래 Mapbox 로고와 © Mapbox © OpenStreetMap 표기는 약관상 필요해 끄지 않는다
export type MapPin = { token: string; lat: number; lng: number; label: string; low: boolean; on: boolean; name: string; dim?: boolean; est?: boolean; price?: number | null }; // est: 예약처 확인 전 예상 금액 (회색 핀), price: 묶음 핀 금액 범위용
// 동네 분위기: 도시(없으면 끔), 켜짐 여부, 고른 분위기 하나(없으면 전부)
// avg: 구역 id → 알약에 붙일 '평균 28만' (확인 총액 2곳 이상인 구역만)
export type VibeView = { city: City | null; on: boolean; pick: VibeKey | null; avg?: Record<string, string> };
// 가장 가까운 역 (지도에 그려진 역 라벨에서 찾은 것만, 직선거리 m)
export type NearStation = { name: string; m: number } | null;

// focus: 고른 동네에 숙소가 0곳일 때 카메라만 그 구역으로 (key가 바뀔 때 한 번). fit: 처음 핀 전체를 맞출 때의 여백·최대 줌
export type MapFocus = { key: string; box: [[number, number], [number, number]] } | null;
// tip: 고른 핀 위에 띄우는 작은 요약 (넓은 지도 창). 누르면 onTip
export type MapTip = { token: string; lat: number; lng: number; title: string; line: string } | null;
// fitKey: 바뀌면 핀 전체를 다시 맞춘다 (새 검색 결과를 같은 지도에 다시 그릴 때. 지도는 새로 만들지 않는다)
// onBounds: 지도를 움직일 때마다 지금 보이는 범위 [서, 남, 동, 북]. onBlank: 핀이 아닌 빈 곳을 눌렀을 때
// extras: 상세 페이지 편의시설 작은 핀 (누르면 이름·도보 분)
export type ExtraPin = { id: string; lat: number; lng: number; kind: string; title: string; sub: string };
type Props = { token: string; pins: MapPin[]; ring: [number, number] | null; vibe: VibeView; focus?: MapFocus; tip?: MapTip; onTip?: () => void; fit?: { padding: number; maxZoom: number }; fitKey?: string; onPick: (token: string) => void; onVibe?: (k: VibeKey) => void; onFail: (why: "rejected" | "error") => void; onStation?: (s: NearStation) => void; onBounds?: (b: [number, number, number, number]) => void; onBlank?: () => void; extras?: ExtraPin[]; start?: CityView | null };

const RING_SRC = "tb-rings";
const STATION_SRC = "tb-station-line";
const WALK_MIN_ZOOM = 13.2; // 도보 5·10분 원은 이 줌부터
const STATION_MIN_ZOOM = 13;

export default function StayMap({ token, pins, ring, vibe, focus = null, tip = null, onTip, fit, fitKey, onPick, onVibe, onFail, onStation, onBounds, onBlank, extras, start = null }: Props) {
  const startRef = useRef(start);
  startRef.current = start;
  const boundsRef = useRef(onBounds);
  boundsRef.current = onBounds;
  const blankRef = useRef(onBlank);
  blankRef.current = onBlank;
  const extraMarks = useRef<mapboxgl.Marker[]>([]);
  const ringRef = useRef(ring);
  ringRef.current = ring;
  const stationRef = useRef(onStation);
  stationRef.current = onStation;
  const lastStation = useRef<string>("");
  const popup = useRef<mapboxgl.Popup | null>(null);
  const tipRef = useRef(onTip);
  tipRef.current = onTip;
  const tags = useRef<mapboxgl.Marker[]>([]);
  const vibeRef = useRef(vibe);
  vibeRef.current = vibe;
  const vibePick = useRef(onVibe);
  vibePick.current = onVibe;
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<mapboxgl.Map | null>(null);
  const markers = useRef(new Map<string, mapboxgl.Marker>());
  const fitted = useRef(false);
  const pinsRef = useRef(pins);
  pinsRef.current = pins;
  const pickRef = useRef(onPick);
  pickRef.current = onPick;
  // 사람이 지도를 직접 끌거나 확대·축소했으면, 새 검색 전까지 핀 전체 맞춤(fitBounds)을 다시 하지 않는다
  const userMoved = useRef(false);
  // 겹치는 가격 핀을 합친 묶음 핀 ('3곳 · 26만~42만')
  const clusterMarks = useRef<mapboxgl.Marker[]>([]);

  useEffect(() => {
    if (!box.current) return;
    let m: mapboxgl.Map;
    try {
      mapboxgl.accessToken = token;
      m = new mapboxgl.Map({
        container: box.current,
        style: "mapbox://styles/mapbox/streets-v12",
        pitch: 0,
        center: start ? [start.lng, start.lat] : [pins[0]?.lng ?? 135.5, pins[0]?.lat ?? 34.68],
        zoom: start ? start.zoom : 13,
        attributionControl: true,
        cooperativeGestures: false,
        language: "ko",
      });
    } catch (e) {
      console.warn("[map] init", e instanceof Error ? e.message : e);
      onFail("error");
      return;
    }
    map.current = m;
    m.addControl(new mapboxgl.NavigationControl({ showCompass: false }), "top-right");
    m.addControl(new ThreeDControl(), "top-right");
    m.on("error", (e) => {
      // 토큰이 틀렸거나 스타일을 못 받으면 목록으로 돌아간다
      const status = (e.error as { status?: number } | undefined)?.status;
      console.warn("[map] error", status ?? "", e.error?.message ?? "");
      if (status === 401 || status === 403) onFail("rejected");
    });
    m.on("style.load", () => applyTheme(m));
    m.on("load", () => {
      // 선택 숙소 도보 5분(400m)·10분(800m) 원: 안쪽은 점선 + 옅은 채우기(0.08), 바깥은 연한 점선. 줌 13.2부터만
      m.addSource(RING_SRC, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      m.addLayer({ id: "tb-ring-fill", type: "fill", source: RING_SRC, minzoom: WALK_MIN_ZOOM, filter: ["==", ["get", "kind"], "fill"], paint: { "fill-color": "#1A1A18", "fill-opacity": 0.08 } });
      m.addLayer({ id: "tb-rings", type: "line", source: RING_SRC, minzoom: WALK_MIN_ZOOM, filter: ["==", ["get", "kind"], "line"], paint: { "line-color": "#1A1A18", "line-width": 1.5, "line-dasharray": [2, 2], "line-opacity": ["get", "op"] } });
      m.addLayer({ id: "tb-ring-labels", type: "symbol", source: RING_SRC, minzoom: WALK_MIN_ZOOM, filter: ["==", ["get", "kind"], "line"], layout: { "symbol-placement": "line", "text-field": ["get", "label"], "text-size": 11 }, paint: { "text-color": "#5D6475", "text-halo-color": "#FFFFFF", "text-halo-width": 1.5 } });
      // 가장 가까운 역까지 얇은 먹색 점선
      m.addSource(STATION_SRC, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      m.addLayer({ id: "tb-station-line", type: "line", source: STATION_SRC, minzoom: STATION_MIN_ZOOM, paint: { "line-color": "#1A1A18", "line-width": 1, "line-dasharray": [1.5, 2], "line-opacity": 0.7 } });
      drawRing(m, ringRef.current);
      drawVibes(m, vibeRef.current);
      placeTags(m, vibeRef.current);
    });
    // 동네 라벨은 도시 전체가 보이는 줌(9)부터 가격 핀과 겹치기 전(14.3)까지.
    // 처음 열 때 전체 핀 맞춤(fitBounds)이 끝나기 전에 한 번만 재면 라벨이 숨은 채 남을 수 있어서,
    // load · moveend · idle · resize 때마다 지금 줌을 다시 재고 겹침도 다시 정리한다 (지도 안에서만 계산, 호출 없음)
    const fade = () => {
      const z = m.getZoom();
      const hide = !(z >= 9 && z < 14.3);
      box.current?.classList.toggle("tb-vibe-hide", hide);
    };
    const settle = () => {
      fade();
      declutter(m);
    };
    // 가장 가까운 역: 이동·타일 그리기가 다 끝난 idle 때만 지금 그려진 역 라벨을 찾는다 (줌 13 미만·못 찾으면 조용히 숨김)
    const findStation = () => {
      let hit: { name: string; m: number; at: [number, number] } | null = null;
      try {
        hit = nearestStation(m, ringRef.current);
      } catch {
        hit = null;
      }
      const key = hit ? `${hit.name}:${Math.round(hit.m)}` : "";
      if (key === lastStation.current) return;
      lastStation.current = key;
      const src = m.getSource(STATION_SRC) as mapboxgl.GeoJSONSource | undefined;
      const r = ringRef.current;
      src?.setData({ type: "FeatureCollection", features: hit && r ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [[r[1], r[0]], hit.at] } }] : [] });
      stationRef.current?.(hit ? { name: hit.name, m: hit.m } : null);
    };
    m.on("idle", findStation);
    const sendBounds = () => {
      const b = m.getBounds();
      if (b) boundsRef.current?.([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]);
    };
    m.on("moveend", sendBounds);
    m.on("load", sendBounds);
    m.on("click", () => blankRef.current?.());
    // 목록·지도 폭을 바꾸면(목록+지도 ↔ 지도만) 지도는 그대로 두고 크기만 다시 잰다
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && box.current) {
      ro = new ResizeObserver(() => {
        if (box.current && box.current.offsetWidth > 0) m.resize();
      });
      ro.observe(box.current);
    }
    m.on("zoom", fade);
    // originalEvent가 있으면 사람이 한 조작 (코드로 옮긴 카메라는 없다)
    const touched = (e: object) => {
      if ((e as { originalEvent?: unknown }).originalEvent) userMoved.current = true;
    };
    m.on("dragstart", touched);
    m.on("zoomstart", touched);
    m.on("rotatestart", touched);
    m.on("pitchstart", touched);
    const regroup = () => recluster(m);
    m.on("load", regroup);
    m.on("zoomend", regroup);
    m.on("rotateend", regroup);
    m.on("pitchend", regroup);
    m.on("resize", regroup);
    m.on("load", settle);
    m.on("moveend", settle);
    m.on("idle", settle);
    m.on("resize", settle);
    const ms = markers.current;
    const ts = tags.current;
    const xs = extraMarks.current;
    const cs = clusterMarks.current;
    return () => {
      ro?.disconnect();
      cs.forEach((mk) => mk.remove());
      cs.length = 0;
      xs.forEach((mk) => mk.remove());
      xs.length = 0;
      ts.forEach((mk) => mk.remove());
      ts.length = 0;
      ms.forEach((mk) => mk.remove());
      ms.clear();
      m.remove();
      map.current = null;
      fitted.current = false;
    };
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  // 핀: 새로 생긴 것만 만들고, 빠진 것은 지운다. 글자·강조는 매번 맞춘다
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const ms = markers.current;
    const keep = new Set(pins.map((p) => p.token));
    ms.forEach((mk, t) => {
      if (!keep.has(t)) {
        mk.remove();
        ms.delete(t);
      }
    });
    for (const p of pins) {
      let mk = ms.get(p.token);
      if (!mk) {
        const el = document.createElement("button");
        el.type = "button";
        el.className = "tb-pin";
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          pickRef.current(p.token);
        });
        mk = new mapboxgl.Marker({ element: el, anchor: "bottom" }).setLngLat([p.lng, p.lat]).addTo(m);
        ms.set(p.token, mk);
      }
      const el = mk.getElement() as HTMLButtonElement;
      el.textContent = p.label;
      el.setAttribute("aria-label", `${p.name} ${p.label}`);
      el.setAttribute("aria-pressed", p.on ? "true" : "false");
      el.classList.toggle("low", p.low);
      el.classList.toggle("on", p.on);
      el.classList.toggle("est", !!p.est);
      el.classList.toggle("dim", !!p.dim && !p.on);
      // 목록에서 마우스를 올린 숙소·고른 숙소는 맨 앞 (다른 핀·묶음 핀 위)
      el.style.zIndex = p.on ? "10" : p.low ? "2" : "1";
    }
    // 처음 한 번은 모든 핀이 보이게 맞춘다 (지도가 다 뜬 뒤 한 번 더: 창 크기가 정해지기 전에 맞추면 어긋난다).
    // 그사이 사람이 지도를 움직였으면 다시 맞추지 않는다
    if (!fitted.current && pins.length) {
      fitted.current = true;
      fitAll(m);
      m.once("load", () => {
        if (!userMoved.current) fitAll(m);
      });
    }
    recluster(m);
  }, [pins]); // eslint-disable-line react-hooks/exhaustive-deps

  // 새 검색 결과: 같은 지도에서 핀 전체를 다시 맞춘다
  const lastFit = useRef(fitKey);
  useEffect(() => {
    const m = map.current;
    if (!m || fitKey === lastFit.current) return;
    lastFit.current = fitKey;
    userMoved.current = false; // 새 검색: 다시 전체 맞춤부터
    if (pinsRef.current.length) fitAll(m);
  }, [fitKey, pins.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // 편의시설 작은 핀 (상세 페이지 [지도에 표시]를 켰을 때만)
  useEffect(() => {
    const m = map.current;
    extraMarks.current.forEach((mk) => mk.remove());
    extraMarks.current = [];
    if (!m || !extras?.length) return;
    for (const x of extras) {
      const el = document.createElement("button");
      el.type = "button";
      el.className = `tb-apin ${x.kind}`;
      el.setAttribute("aria-label", `${x.title} ${x.sub}`);
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        popup.current?.remove();
        const box = document.createElement("div");
        box.className = "tb-apin-tip";
        const t = document.createElement("strong");
        t.textContent = x.title;
        const l = document.createElement("small");
        l.textContent = x.sub;
        box.append(t, l);
        popup.current = new mapboxgl.Popup({ offset: 14, closeButton: false, className: "tb-pin-pop", maxWidth: "220px" }).setLngLat([x.lng, x.lat]).setDOMContent(box).addTo(m);
      });
      extraMarks.current.push(new mapboxgl.Marker({ element: el, anchor: "center" }).setLngLat([x.lng, x.lat]).addTo(m));
    }
  }, [extras]); // eslint-disable-line react-hooks/exhaustive-deps

  // 처음 맞출 때의 안쪽 여백: 지도 위 버튼·안내 상자에 핀 말풍선이 가리지 않게 실제 크기를 잰다.
  // 위: '이 지역에서 다시 검색'·동네 분위기 칩 아래 + 핀 말풍선 높이, 오른쪽: +/−/3D 버튼 폭 + 12px, 아래: 가격 안내 상자 위, 왼쪽: 16px.
  // 핀은 좌표 위로 말풍선이 서고 좌우로 반쯤 퍼지므로 그만큼(PIN_H, PIN_HALF_W)을 더한다
  function padOf(): { top: number; right: number; bottom: number; left: number } {
    const PIN_H = 34;
    const PIN_HALF_W = 30;
    const el = box.current;
    const wrap = el?.parentElement;
    if (!el || !wrap) return { top: 60 + PIN_H, bottom: 140, left: 16 + PIN_HALF_W, right: 40 + PIN_HALF_W };
    const r = el.getBoundingClientRect();
    const below = (sel: string) => Math.max(0, ...[...wrap.querySelectorAll<HTMLElement>(sel)].filter((x) => x.offsetHeight > 0).map((x) => x.getBoundingClientRect().bottom - r.top));
    const above = (sel: string) => Math.max(0, ...[...wrap.querySelectorAll<HTMLElement>(sel)].filter((x) => x.offsetHeight > 0).map((x) => r.bottom - x.getBoundingClientRect().top));
    const ctrl = [...el.querySelectorAll<HTMLElement>(".mapboxgl-ctrl-top-right")].filter((x) => x.offsetWidth > 0).map((x) => r.right - x.getBoundingClientRect().left);
    const pad = {
      top: Math.max(16, below(".tb-bigmap-area, .tb-bigmap-vibe, .tb-mapx-top")) + 12 + PIN_H,
      right: Math.max(0, ...ctrl) + 12 + PIN_HALF_W,
      bottom: Math.max(16, above(".tb-bigmap-legend, .tb-map-legend")) + 12,
      left: 16 + PIN_HALF_W,
    };
    // 지도가 아주 작으면(휴대폰 미리보기) 여백이 화면을 다 먹지 않게 줄인다
    const maxV = r.height * 0.45;
    const maxH = r.width * 0.4;
    return { top: Math.min(pad.top, maxV), bottom: Math.min(pad.bottom, maxV), left: Math.min(pad.left, maxH), right: Math.min(pad.right, maxH) };
  }

  function fitAll(m: mapboxgl.Map) {
    const ps = pinsRef.current;
    if (!ps.length) return;
    m.resize();
    const padding = padOf();
    // 도시 이름으로 찾은 결과: 교외 핀까지 다 넣지 않고 도심 중심·도심 줌으로 (휴대폰처럼 좁은 화면은 조금 더 넓게).
    // 같은 여백을 줘서 가운데가 버튼에 가리지 않는 쪽으로 온다
    const cv = startRef.current;
    if (cv) {
      const narrow = (box.current?.clientWidth ?? 800) < 600;
      m.jumpTo({ center: [cv.lng, cv.lat], zoom: cv.zoom - (narrow ? 0.6 : 0), padding });
      recluster(m);
      return;
    }
    const b = new mapboxgl.LngLatBounds();
    ps.forEach((p) => b.extend([p.lng, p.lat]));
    m.fitBounds(b, { padding, maxZoom: fit ? fit.maxZoom : 14.5, duration: 0 });
    recluster(m);
  }

  // 말풍선끼리 겹치는 핀을 묶음 핀 하나로 ('[3곳] 26만'). 고른·마우스를 올린 핀은 묶지 않는다.
  // 묶음 핀을 누르면 한 단계 확대해서 풀어 준다. 지도 안 계산만 (호출 없음)
  function recluster(m: mapboxgl.Map) {
    clusterMarks.current.forEach((mk) => mk.remove());
    clusterMarks.current = [];
    const ps = pinsRef.current;
    const ms = markers.current;
    const pts = ps.map((p) => {
      const pt = m.project([p.lng, p.lat]);
      const el = ms.get(p.token)?.getElement();
      return { id: p.token, x: pt.x, y: pt.y, w: el?.offsetWidth || 8 * p.label.length + 20, h: el?.offsetHeight || 28, fixed: p.on };
    });
    const groups = m.getZoom() >= 16.5 ? [] : clusterPins(pts);
    const hidden = new Set(groups.flat());
    ms.forEach((mk, t) => (mk.getElement().style.visibility = hidden.has(t) ? "hidden" : ""));
    for (const g of groups) {
      const members = ps.filter((p) => g.includes(p.token));
      const lng = members.reduce((a, p) => a + p.lng, 0) / members.length;
      const lat = members.reduce((a, p) => a + p.lat, 0) / members.length;
      const el = document.createElement("button");
      el.type = "button";
      el.className = "tb-pin tb-pin-group";
      const c = clusterParts(members);
      el.classList.toggle("est", c.est);
      // '[N곳] 17.1만': 곳 수는 작은 칩, 금액은 한 개만
      const n = document.createElement("b");
      n.className = "tb-pin-n";
      n.textContent = c.count;
      el.appendChild(n);
      if (c.price) el.appendChild(document.createTextNode(` ${c.price}`));
      el.setAttribute("aria-label", `숙소 ${members.length}곳 묶음${c.price ? `, ${c.est ? "예상 " : ""}최저 ${c.price.replace("~", "")}` : ""}, 눌러서 확대`);
      el.style.zIndex = "4";
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        userMoved.current = true; // 사람이 고른 확대: 이후 목록이 바뀌어도 맞춤을 다시 하지 않는다
        m.easeTo({ center: [lng, lat], zoom: Math.min(m.getZoom() + 1, 18), duration: 400 });
      });
      clusterMarks.current.push(new mapboxgl.Marker({ element: el, anchor: "bottom" }).setLngLat([lng, lat]).addTo(m));
    }
  }

  useEffect(() => {
    const m = map.current;
    popup.current?.remove();
    popup.current = null;
    if (!m || !tip) return;
    const el = document.createElement("button");
    el.type = "button";
    el.className = "tb-pin-tip";
    const t = document.createElement("strong");
    t.textContent = tip.title;
    const l = document.createElement("small");
    l.textContent = tip.line;
    el.append(t, l);
    el.addEventListener("click", () => tipRef.current?.());
    popup.current = new mapboxgl.Popup({ offset: 40, closeButton: false, closeOnClick: false, className: "tb-pin-pop", maxWidth: "260px" }).setLngLat([tip.lng, tip.lat]).setDOMContent(el).addTo(m);
  }, [tip?.token, tip?.line]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const m = map.current;
    if (!m || !focus) return;
    m.fitBounds(focus.box, { padding: fit?.padding ?? 48, maxZoom: 14, duration: 600 });
  }, [focus?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const m = map.current;
    if (m?.getSource(RING_SRC)) drawRing(m, ring);
    if (m && ring) m.easeTo({ center: [ring[1], ring[0]], duration: 400 });
    if (m && !ring) m.triggerRepaint(); // 원을 끄면 다음 idle에서 역 줄도 지운다
  }, [ring?.[0], ring?.[1]]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const m = map.current;
    if (!m?.getSource(RING_SRC)) return; // 아직 load 전이면 load에서 그린다
    drawVibes(m, vibe);
    placeTags(m, vibe);
  }, [vibe.city?.id, vibe.on, vibe.pick, JSON.stringify(vibe.avg ?? {})]); // eslint-disable-line react-hooks/exhaustive-deps

  // 구역 이름표: 지도 글꼴은 컬러 이모지를 못 그려서 HTML 알약으로 띄운다. 누르면 그 분위기만 보기
  function placeTags(m: mapboxgl.Map, v: VibeView) {
    tags.current.forEach((mk) => mk.remove());
    tags.current = [];
    if (!v.city || !v.on) return;
    for (const z of v.city.zones) {
      if (v.pick && z.vibe !== v.pick) continue;
      const k = VIBES[z.vibe];
      const el = document.createElement("button");
      el.type = "button";
      el.className = "tb-vibe-tag";
      el.style.setProperty("--vc", k.color);
      el.dataset.r = String(z.radiusMeters);
      el.title = `${z.name} · ${z.desc}`;
      el.setAttribute("aria-label", `${z.name} ${k.label}: ${z.desc}`);
      const top = document.createElement("span");
      // 이번 검색에서 이 구역 안 확인 총액이 2곳 이상이면 평균을 함께 (없으면 분위기 이름만)
      const a = v.avg?.[z.id];
      top.textContent = a ? `${k.emoji} ${k.label} · 평균 ${a}` : `${k.emoji} ${k.label}`;
      const sub = document.createElement("small");
      sub.textContent = z.name;
      el.append(top, sub);
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        vibePick.current?.(z.vibe);
      });
      el.style.zIndex = "0";
      tags.current.push(new mapboxgl.Marker({ element: el, anchor: "center" }).setLngLat(z.center).addTo(m));
    }
    declutter(m);
  }

  // 이름표끼리 겹치면 큰 구역 것만 남긴다 (가까운 동네가 많은 난바·신주쿠에서 글자가 포개지지 않게). 확대하면 다시 보인다
  function declutter(m: mapboxgl.Map) {
    const list = [...tags.current].sort((a, b) => (b.getElement().dataset.r ? +b.getElement().dataset.r! : 0) - (a.getElement().dataset.r ? +a.getElement().dataset.r! : 0));
    const taken: { x0: number; y0: number; x1: number; y1: number }[] = [];
    for (const mk of list) {
      const el = mk.getElement();
      const pt = m.project(mk.getLngLat());
      const w = (el.offsetWidth || 140) / 2 + 4;
      const h = (el.offsetHeight || 36) / 2 + 2;
      const r = { x0: pt.x - w, y0: pt.y - h, x1: pt.x + w, y1: pt.y + h };
      const hit = taken.some((t) => r.x0 < t.x1 && r.x1 > t.x0 && r.y0 < t.y1 && r.y1 > t.y0);
      el.classList.toggle("tb-vibe-off", hit);
      if (!hit) taken.push(r);
    }
  }

  return <div ref={box} className="tb-map-canvas" />;
}

// 바탕은 streets-v12 그대로 (역 아이콘·철도·공원·도로 위계가 익숙하게 보이게). 추가 호출 없이 받은 스타일의 색·라벨만 조금 바꾼다.
// 물·공원은 부드럽게, 진한 주황 큰 도로는 지도 핀과 헷갈리지 않게 크림·앰버로.
// 라벨은 지명·장소 이름(name 계열)을 쓰는 레이어만 한국어 우선. 도로 번호판·출구 번호는 건드리지 않는다.
// 레이어 이름은 스타일 판마다 다를 수 있어 하나가 실패해도 나머지는 그대로 적용한다
const C = { water: "#BFE0F2", park: "#D8EBD6", motorway: "#F3D9A4", trunk: "#F7E4BE", motorwayCase: "#E2C48E", trunkCase: "#E8D3A8" };
const KO: mapboxgl.ExpressionSpecification = ["coalesce", ["get", "name_ko"], ["get", "name_en"], ["get", "name"]];
const NAME_REF = /"(name|name_en|name_local|name_ko|name_[a-z-]+)"/;
const NOT_NAME = /shield|road-number|motorway-junction|exit|ref|housenum|address/;

const set = (fn: () => void) => {
  try {
    fn();
  } catch {
    /* 이 스타일에 없는 레이어·속성은 건너뛴다 */
  }
};

// 지도에 남길 장소 이름 (Mapbox streets poi_label class): 공원·명소·유적·문화시설만
const POI_KEEP: mapboxgl.FilterSpecification = ["match", ["get", "class"], ["park_like", "landmark", "historic", "arts_and_entertainment"], true, false];

function applyTheme(m: mapboxgl.Map) {
  const layers = m.getStyle()?.layers ?? [];
  for (const l of layers) {
    const src = (l as { "source-layer"?: string })["source-layer"] ?? "";
    const id = l.id;
    if (l.type === "fill") {
      if (src === "water" || id === "water") set(() => m.setPaintProperty(id, "fill-color", C.water));
      else if (/national-park/.test(id)) set(() => m.setPaintProperty(id, "fill-color", C.park));
    } else if (l.type === "line") {
      if (src === "waterway") set(() => m.setPaintProperty(id, "line-color", C.water));
      else if (/road-motorway-trunk|bridge-motorway-trunk|tunnel-motorway-trunk/.test(id)) {
        const cas = /case/.test(id);
        set(() => m.setPaintProperty(id, "line-color", ["match", ["get", "class"], "motorway", cas ? C.motorwayCase : C.motorway, cas ? C.trunkCase : C.trunk]));
      }
    } else if (l.type === "symbol") {
      // 가게·식당 같은 잡다한 장소 이름은 끄고 명소·공원만 남긴다 (역·노선은 transit 레이어라 그대로)
      if (src === "poi_label") {
        const old = m.getFilter(id);
        set(() => m.setFilter(id, old ? ["all", old, POI_KEEP] : POI_KEEP));
      }
      const tf = (l as { layout?: Record<string, unknown> }).layout?.["text-field"];
      if (tf === undefined || NOT_NAME.test(id)) continue;
      if (NAME_REF.test(JSON.stringify(tf))) set(() => m.setLayoutProperty(id, "text-field", KO));
    }
  }
  // 공원·녹지: 기본 landuse 색 위에 같은 모양으로 한 번 덮는다 (원래 색 식을 건드리지 않게)
  const i = layers.findIndex((l) => l.id === "landuse");
  const src = Object.keys(m.getStyle()?.sources ?? {}).find((k) => /composite|streets/.test(k));
  if (i >= 0 && src && !m.getLayer("tb-parks")) {
    set(() =>
      m.addLayer(
        { id: "tb-parks", type: "fill", source: src, "source-layer": "landuse", filter: ["match", ["get", "class"], ["park", "grass", "cemetery", "pitch", "wood", "scrub", "garden", "golf_course"], true, false], paint: { "fill-color": C.park } },
        layers[i + 1]?.id,
      ),
    );
  }
}

// 첫 지명 라벨 레이어 (동네 구역 색은 이 아래에 깔아 글자를 가리지 않게)
function firstNameLayer(m: mapboxgl.Map): string | undefined {
  return (m.getStyle()?.layers ?? []).find((l) => l.type === "symbol" && NAME_REF.test(JSON.stringify((l as { layout?: Record<string, unknown> }).layout?.["text-field"] ?? "")))?.id;
}

// 3D 건물: 기본 꺼짐. 버튼을 누를 때만 기울이고 건물 레이어를 더한다
const B3D = "tb-3d-buildings";
function set3d(m: mapboxgl.Map, on: boolean) {
  if (on) {
    const src = Object.keys(m.getStyle()?.sources ?? {}).find((k) => /composite|streets/.test(k));
    if (src && !m.getLayer(B3D)) {
      set(() =>
        m.addLayer(
          {
            id: B3D,
            type: "fill-extrusion",
            source: src,
            "source-layer": "building",
            minzoom: 14.5,
            filter: ["==", ["get", "extrude"], "true"],
            paint: { "fill-extrusion-color": "#E8E4DC", "fill-extrusion-opacity": 0.55, "fill-extrusion-height": ["get", "height"], "fill-extrusion-base": ["get", "min_height"] },
          },
          firstNameLayer(m),
        ),
      );
    }
    m.easeTo({ pitch: 45, duration: 500 });
  } else {
    if (m.getLayer(B3D)) set(() => m.removeLayer(B3D));
    m.easeTo({ pitch: 0, duration: 400 });
  }
}

class ThreeDControl implements mapboxgl.IControl {
  private box: HTMLDivElement | null = null;
  onAdd(m: mapboxgl.Map) {
    const box = document.createElement("div");
    box.className = "mapboxgl-ctrl mapboxgl-ctrl-group tb-3d-ctrl";
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = "3D";
    b.setAttribute("aria-pressed", "false");
    b.setAttribute("aria-label", "건물 입체로 보기");
    b.addEventListener("click", () => {
      const on = b.getAttribute("aria-pressed") !== "true";
      b.setAttribute("aria-pressed", on ? "true" : "false");
      set3d(m, on);
    });
    box.appendChild(b);
    this.box = box;
    return box;
  }
  onRemove() {
    this.box?.remove();
    this.box = null;
  }
}

// 동네 분위기 구역: 도시 하나 = GeoJSON 소스 하나. 채우기는 지명 아래, 점선 외곽선. 투명도 기준은 줌 13 → 15 하나로
const VIBE_SRC = "tb-vibes";
function drawVibes(m: mapboxgl.Map, v: VibeView) {
  if (!m.getSource(VIBE_SRC)) {
    const before = firstNameLayer(m);
    set(() => {
      m.addSource(VIBE_SRC, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      m.addLayer({ id: "tb-vibe-fill", type: "fill", source: VIBE_SRC, paint: { "fill-color": ["get", "color"], "fill-opacity": ["interpolate", ["linear"], ["zoom"], 13, 0.28, 15, 0.06] } }, before);
      m.addLayer({ id: "tb-vibe-line", type: "line", source: VIBE_SRC, paint: { "line-color": ["get", "color"], "line-width": 1.5, "line-dasharray": [2, 2], "line-opacity": ["interpolate", ["linear"], ["zoom"], 13, 0.65, 15, 0.15] } }, before);
    });
  }
  const src = m.getSource(VIBE_SRC) as mapboxgl.GeoJSONSource | undefined;
  const data = v.city && v.on ? zonesGeoJSON(v.city) : { type: "FeatureCollection" as const, features: [] };
  if (v.pick) data.features = data.features.filter((f) => f.properties.vibe === v.pick);
  src?.setData(data);
}
function drawRing(m: mapboxgl.Map, ring: [number, number] | null) {
  const src = m.getSource(RING_SRC) as mapboxgl.GeoJSONSource | undefined;
  if (!src) return;
  const walk = [
    { r: 400, label: "도보 약 5분", op: 0.55 },
    { r: 800, label: "도보 약 10분", op: 0.3 },
  ];
  src.setData({
    type: "FeatureCollection",
    features: ring
      ? [
          { type: "Feature" as const, properties: { kind: "fill" }, geometry: { type: "Polygon" as const, coordinates: [circleRing(ring[0], ring[1], 400)] } },
          ...walk.map((w) => ({ type: "Feature" as const, properties: { kind: "line", label: w.label, op: w.op }, geometry: { type: "LineString" as const, coordinates: circleRing(ring[0], ring[1], w.r) } })),
        ]
      : [],
  });
}

// 지금 그려진 역 라벨 중 선택 숙소에서 1.2km 안 가장 가까운 곳 ([lat, lng] 숙소 기준). 버스 정류장·출구는 뺀다
function nearestStation(m: mapboxgl.Map, ring: [number, number] | null): { name: string; m: number; at: [number, number] } | null {
  if (!ring || m.getZoom() < STATION_MIN_ZOOM) return null;
  const ids = (m.getStyle()?.layers ?? [])
    .filter((l) => l.type === "symbol" && ((l as { "source-layer"?: string })["source-layer"] === "transit_stop_label" || /transit-label|transit_stop|rail-label|station/.test(l.id)))
    .map((l) => l.id)
    .filter((id) => !!m.getLayer(id));
  if (!ids.length) return null;
  const here: [number, number] = [ring[1], ring[0]];
  let best: { name: string; m: number; at: [number, number] } | null = null;
  for (const raw of m.queryRenderedFeatures({ layers: ids })) {
    const f = raw as unknown as { geometry: { type: string; coordinates: unknown }; properties: Record<string, unknown> | null };
    if (f.geometry?.type !== "Point") continue;
    const p = f.properties ?? {};
    if (p.mode === "bus" || p.stop_type === "entrance") continue;
    const name = String(p.name_ko || p.name_en || p.name || "").trim();
    if (!name) continue;
    const at = f.geometry.coordinates as [number, number];
    const d = haversine(here, at);
    if (d <= STATION_MAX_M && (!best || d < best.m)) best = { name, m: d, at };
  }
  return best;
}
