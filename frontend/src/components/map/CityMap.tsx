/**
 * Иллюстрация карты города (SVG). Это не картографический провайдер:
 * подложка заменится реальной картой, когда подключим провайдера.
 * Растягивается на весь контейнер (preserveAspectRatio="none"), поэтому
 * маркеры позиционируются в процентах.
 */
export function CityMap() {
  return (
    <svg className="absolute inset-0 h-full w-full" viewBox="0 0 1000 640" preserveAspectRatio="none" aria-hidden>
      <rect width="1000" height="640" fill="var(--color-map-land)" />
      {/* кварталы */}
      <g fill="var(--color-map-block)">
        {[
          [40, 40, 170, 120], [250, 30, 130, 110], [600, 20, 150, 90], [790, 40, 170, 100],
          [40, 210, 160, 150], [240, 190, 140, 120], [560, 160, 170, 130], [780, 180, 180, 150],
          [60, 420, 150, 170], [250, 400, 160, 120], [480, 370, 140, 110], [660, 390, 120, 170], [820, 380, 150, 200],
          [250, 560, 180, 60], [470, 520, 150, 100],
        ].map(([x, y, w, h], i) => (
          <rect key={i} x={x} y={y} width={w} height={h} rx="10" />
        ))}
      </g>
      {/* парки */}
      <g fill="var(--color-map-park)">
        <rect x="400" y="190" width="130" height="150" rx="40" />
        <rect x="420" y="30" width="140" height="100" rx="30" />
        <rect x="660" y="580" width="140" height="50" rx="20" />
      </g>
      {/* река / канал */}
      <path d="M-10 150 C 120 170, 200 120, 330 160 S 420 330, 360 420 S 330 600, 420 660" fill="none" stroke="var(--color-map-water)" strokeWidth="26" strokeLinecap="round" />
      {/* дороги: подложка и полотно */}
      <g fill="none" strokeLinecap="round">
        <g stroke="var(--color-map-road-edge)" strokeWidth="22">
          <path d="M0 180 H1000 M0 370 H1000 M220 0 V640 M545 0 V640 M770 0 V640 M0 600 L1000 520" />
        </g>
        <g stroke="var(--color-map-road)" strokeWidth="16">
          <path d="M0 180 H1000 M0 370 H1000 M220 0 V640 M545 0 V640 M770 0 V640 M0 600 L1000 520" />
        </g>
        <g stroke="var(--color-map-road)" strokeWidth="7">
          <path d="M0 95 H1000 M0 280 H1000 M0 480 H760 M120 0 V640 M380 0 V370 M660 0 V640 M890 0 V640" />
        </g>
        {/* кольцевая */}
        <circle cx="545" cy="280" r="250" stroke="var(--color-map-ring)" strokeWidth="10" />
      </g>
    </svg>
  );
}

export const DISTRICT_LABELS = [
  { name: "Шайхантахур", x: 13, y: 9 },
  { name: "Юнусабад", x: 70, y: 4 },
  { name: "Мирзо-Улугбек", x: 88, y: 46 },
  { name: "Яккасарай", x: 50, y: 91 },
  { name: "Чиланзар", x: 10, y: 88 },
];
