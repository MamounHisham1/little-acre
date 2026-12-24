/** Drawn SVG icons for the interface: one line weight, crisp at every phone density. */
import type { GoodsId } from '../game/types';

interface IconProps {
  size?: number;
  title?: string;
}

const base = (size = 20, title?: string): Record<string, string | number | undefined> => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  'stroke-width': 1.85,
  'stroke-linecap': 'round',
  'stroke-linejoin': 'round',
  role: title ? 'img' : undefined,
  'aria-hidden': title ? undefined : 'true',
});

/** A filled shape for icons that read better solid, such as the star on the level badge. */
const solid = (size = 20): Record<string, string | number> => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'currentColor',
  stroke: 'none',
  'aria-hidden': 'true',
});

export function Star({ size, title }: IconProps) {
  return (
    <svg {...solid(size)} role={title ? 'img' : undefined} aria-hidden={title ? undefined : 'true'}>
      {title && <title>{title}</title>}
      <path d="M12 2.4l2.9 5.9 6.5.9-4.7 4.6 1.1 6.4L12 17.1l-5.8 3.1 1.1-6.4L2.6 9.2l6.5-.9z" />
    </svg>
  );
}

export function Coin({ size, title }: IconProps) {
  return (
    <svg {...base(size, title)}>
      {title && <title>{title}</title>}
      <circle cx="12" cy="12" r="8.5" fill="#f7cf54" stroke="#9e6d12" />
      <path
        d="M12 7.5v9M9.5 9.8c.5-1 1.4-1.5 2.5-1.5 1.5 0 2.5.7 2.5 1.9 0 1.1-.9 1.7-2.5 1.7s-2.5.6-2.5 1.7c0 1.2 1 1.9 2.5 1.9 1.1 0 2-.5 2.5-1.5"
        stroke="#805308"
      />
    </svg>
  );
}

export function Gem({ size, title }: IconProps) {
  return (
    <svg {...base(size, title)}>
      {title && <title>{title}</title>}
      <path d="M7 4.5h10l4 5-9 10-9-10z" fill="#67c7e8" stroke="#1e6e8f" />
      <path d="M3 9.5h18M9.5 4.5L8 9.5l4 10 4-10-1.5-5" stroke="#1e6e8f" />
    </svg>
  );
}

export function Plus({ size = 14, title }: IconProps) {
  return (
    <svg {...base(size, title)} stroke-width="2.6">
      {title && <title>{title}</title>}
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function Gear({ size, title }: IconProps) {
  return (
    <svg {...base(size, title)}>
      {title && <title>{title}</title>}
      <circle cx="12" cy="12" r="3.4" />
      <path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7" />
    </svg>
  );
}

export function Backpack({ size, title }: IconProps) {
  return (
    <svg {...base(size, title)}>
      {title && <title>{title}</title>}
      <path d="M8.5 8V6.2a3.5 3.5 0 0 1 7 0V8" />
      <path d="M6.5 8h11a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2z" />
      <path d="M8.5 8v4.5h7V8M9.5 15.5h5" />
    </svg>
  );
}

export function Hand({ size, title }: IconProps) {
  return (
    <svg {...base(size, title)}>
      {title && <title>{title}</title>}
      <path d="M8 12.5V5.8a1.5 1.5 0 0 1 3 0v5.4M11 11V4.5a1.5 1.5 0 0 1 3 0V11M14 11V5.8a1.5 1.5 0 0 1 3 0v7.7c0 3.6-2.2 6-5.5 6-2.6 0-4-1.1-5.3-3.3L4 13.2a1.5 1.5 0 0 1 2.5-1.6L8 13.5" />
    </svg>
  );
}

export function Clipboard({ size, title }: IconProps) {
  return (
    <svg {...base(size, title)}>
      {title && <title>{title}</title>}
      <rect x="5" y="4.5" width="14" height="16.5" rx="2" />
      <path d="M9 4.5V3.5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v1M8.5 10.5h7M8.5 14.5h5" />
    </svg>
  );
}

export function Clock({ size, title }: IconProps) {
  return (
    <svg {...base(size, title)}>
      {title && <title>{title}</title>}
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5v4.8l3.2 1.8" />
    </svg>
  );
}

export function Wheat({ size, title }: IconProps) {
  return (
    <svg {...base(size, title)}>
      {title && <title>{title}</title>}
      <path d="M12 21V7" />
      <path d="M12 11c-2.6 0-4-1.5-4-4 2.6 0 4 1.5 4 4zM12 11c2.6 0 4-1.5 4-4-2.6 0-4 1.5-4 4zM12 15.5c-2.6 0-4-1.5-4-4 2.6 0 4 1.5 4 4zM12 15.5c2.6 0 4-1.5 4-4-2.6 0-4 1.5-4 4z" />
    </svg>
  );
}

export function Egg({ size, title }: IconProps) {
  return (
    <svg {...base(size, title)}>
      {title && <title>{title}</title>}
      <path d="M12 3.5c3.4 0 6.5 5.6 6.5 9.8a6.5 6.5 0 0 1-13 0C5.5 9.1 8.6 3.5 12 3.5z" />
    </svg>
  );
}

export function Sun({ size, title }: IconProps) {
  return (
    <svg {...base(size, title)}>
      {title && <title>{title}</title>}
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.6 5.6l1.7 1.7M16.7 16.7l1.7 1.7M5.6 18.4l1.7-1.7M16.7 7.3l1.7-1.7" />
    </svg>
  );
}

export function Moon({ size, title }: IconProps) {
  return (
    <svg {...base(size, title)}>
      {title && <title>{title}</title>}
      <path d="M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7z" />
    </svg>
  );
}

export function Camera({ size, title }: IconProps) {
  return (
    <svg {...base(size, title)}>
      {title && <title>{title}</title>}
      <path d="M4 8.5h3.2l1.6-2.5h6.4l1.6 2.5H20a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 20 19.5H4A1.5 1.5 0 0 1 2.5 18v-8A1.5 1.5 0 0 1 4 8.5z" />
      <circle cx="12" cy="13.2" r="3.4" />
    </svg>
  );
}

export function Basket({ size, title }: IconProps) {
  return (
    <svg {...base(size, title)}>
      {title && <title>{title}</title>}
      <path d="M3.5 10h17l-1.7 8.4a2 2 0 0 1-2 1.6H7.2a2 2 0 0 1-2-1.6z" />
      <path d="M8 10l4-6 4 6M9.5 13.5v3.5M14.5 13.5v3.5" />
    </svg>
  );
}

export function BarnIcon({ size, title }: IconProps) {
  return (
    <svg {...base(size, title)}>
      {title && <title>{title}</title>}
      <path d="M3.5 11.5L7 5.5 12 3.5l5 2 3.5 6v8.5h-17z" />
      <path d="M8.5 20v-6.5h7V20M8.5 13.5l7 6.5M15.5 13.5l-7 6.5" />
    </svg>
  );
}

export function FlowerIcon({ size, title }: IconProps) {
  return (
    <svg {...base(size, title)}>
      {title && <title>{title}</title>}
      <circle cx="12" cy="9.5" r="2.6" />
      <path d="M12 3.5a2.4 2.4 0 0 1 2.4 2.4M17.2 6.8a2.4 2.4 0 0 1-.8 3.2M16.5 12.8a2.4 2.4 0 0 1-3.1.9M6.8 6.8a2.4 2.4 0 0 0 .8 3.2M7.5 12.8a2.4 2.4 0 0 0 3.1.9M12 12.2V21M12 17c-2 0-3.5-1-3.5-2.5M12 18.5c2 0 3.5-1 3.5-2.5" />
    </svg>
  );
}

export function WindmillIcon({ size, title }: IconProps) {
  return (
    <svg {...base(size, title)}>
      {title && <title>{title}</title>}
      <path d="M9 20.5L11 9.5h2l2 11M7.5 20.5h9" />
      <circle cx="12" cy="8.5" r="1.4" />
      <path d="M12 8.5L5.5 4.5M12 8.5l6.5-4M12 8.5l-6.5 4M12 8.5l6.5 4" />
    </svg>
  );
}

export function Smile({ size, title }: IconProps) {
  return (
    <svg {...base(size, title)}>
      {title && <title>{title}</title>}
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9 10v.4M15 10v.4M8.5 14.2c1 1.6 2.2 2.3 3.5 2.3s2.5-.7 3.5-2.3" />
    </svg>
  );
}

export function Neutral({ size, title }: IconProps) {
  return (
    <svg {...base(size, title)}>
      {title && <title>{title}</title>}
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9 10v.4M15 10v.4M9 15h6" />
    </svg>
  );
}

export function Chevron({ size, title }: IconProps) {
  return (
    <svg {...base(size, title)}>
      {title && <title>{title}</title>}
      <path d="M9 5.5l6.5 6.5L9 18.5" />
    </svg>
  );
}

export function Close({ size, title }: IconProps) {
  return (
    <svg {...base(size, title)}>
      {title && <title>{title}</title>}
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

export function Expand({ size, title }: IconProps) {
  return (
    <svg {...base(size, title)}>
      {title && <title>{title}</title>}
      <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
    </svg>
  );
}

export function Rotate({ size, title }: IconProps) {
  return (
    <svg {...base(size, title)}>
      {title && <title>{title}</title>}
      <path d="M6.5 8.5A7.5 7.5 0 0 1 19 10.5M17.5 15.5A7.5 7.5 0 0 1 5 13.5" />
      <path d="M19 5.5v5h-5M5 18.5v-5h5" />
    </svg>
  );
}

export function ArrowUp({ size }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M12 19V5.5M6 11l6-5.8L18 11" />
    </svg>
  );
}

export function ArrowDown({ size }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M12 5v13.5M6 13l6 5.8L18 13" />
    </svg>
  );
}

export function ArrowLeft({ size }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M19 12H5.5M11 6l-5.8 6L11 18" />
    </svg>
  );
}

export function ArrowRight({ size }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M5 12h13.5M13 6l5.8 6L13 18" />
    </svg>
  );
}

/** A crisp tinted badge icon for every farm good (crops and barn products). */
export function GoodIcon({ id, size = 24 }: { id: GoodsId; size?: number }) {
  switch (id) {
    case 'wheat':
      return (
        <svg {...base(size)} stroke="#9f6e10">
          <path d="M12 21V6.5" />
          <path
            d="M12 10.5c-2.6 0-4-1.5-4-4 2.6 0 4 1.5 4 4zM12 10.5c2.6 0 4-1.5 4-4-2.6 0-4 1.5-4 4zM12 15c-2.6 0-4-1.5-4-4 2.6 0 4 1.5 4 4zM12 15c2.6 0 4-1.5 4-4-2.6 0-4 1.5-4 4z"
            fill="#f2c44e"
          />
        </svg>
      );
    case 'tomato':
      return (
        <svg {...base(size)} stroke="#8e1b14">
          <circle cx="12" cy="13.5" r="6.5" fill="#e23b2b" />
          <path d="M12 7V4.5M9.5 6.8l2.5 1 2.5-1" stroke="#356f2a" />
        </svg>
      );
    case 'carrot':
      return (
        <svg {...base(size)} stroke="#9a420d">
          <path d="M15.5 8.5L7.5 19.5c-.7.9-2.2-.6-1.3-1.3L11 10.5z" fill="#f07e26" />
          <path d="M14 7.5l2.5-3.5M16.5 9.5l3.5-2.5M15 8.5l4-1" stroke="#3d7a31" />
        </svg>
      );
    case 'corn':
      return (
        <svg {...base(size)} stroke="#9b6d0d">
          <ellipse cx="12" cy="11.5" rx="3.8" ry="6.8" fill="#f5cb3f" />
          <path d="M7.5 13.5c0 4 2 6.5 4.5 6.5s4.5-2.5 4.5-6.5" stroke="#3d7a31" />
        </svg>
      );
    case 'radish':
      return (
        <svg {...base(size)} stroke="#8f1530">
          <path
            d="M12 9c3.2 0 5 2.2 5 5 0 2.6-2.5 4.8-5 6.5-2.5-1.7-5-3.9-5-6.5 0-2.8 1.8-5 5-5z"
            fill="#dc3356"
          />
          <path d="M12 9V4.5M9 6.5l3 2.5 3-2.5" stroke="#3d7a31" />
        </svg>
      );
    case 'pea':
      return (
        <svg {...base(size)} stroke="#2f6621">
          <path d="M5 16.5c2-6.5 7.5-11 14-11.5-.5 6.5-5 12-11.5 14z" fill="#63ae42" />
          <circle cx="10.2" cy="13.8" r="1.4" fill="#d9f0bd" stroke="none" />
          <circle cx="13.2" cy="10.8" r="1.4" fill="#d9f0bd" stroke="none" />
          <circle cx="16" cy="8.2" r="1.2" fill="#d9f0bd" stroke="none" />
        </svg>
      );
    case 'egg':
      return (
        <svg {...base(size)} stroke="#8f6a3b">
          <path
            d="M12 3.8c3.4 0 6.2 5.4 6.2 9.4a6.2 6.2 0 0 1-12.4 0c0-4 2.8-9.4 6.2-9.4z"
            fill="#fbf3df"
          />
        </svg>
      );
    case 'milk':
      return (
        <svg {...base(size)} stroke="#3d6580">
          <path
            d="M9.5 4.5h5v2.5l2 3v9.5a1.5 1.5 0 0 1-1.5 1.5H9a1.5 1.5 0 0 1-1.5-1.5V10l2-3z"
            fill="#eef6fb"
          />
          <path d="M7.5 12.5h9" />
        </svg>
      );
    case 'flour':
      return (
        <svg {...base(size)} stroke="#7d5c32">
          <path
            d="M8 7l-1.5-2.5h11L16 7l2.5 11.5a2 2 0 0 1-2 2.5h-9a2 2 0 0 1-2-2.5z"
            fill="#f3e5c7"
          />
          <path d="M8.5 7.5h7M12 11.5v4.5" />
        </svg>
      );
  }
}

/** Crisp SVG icon for a shop item (producer, decoration, storage upgrade or seed). */
export function ShopItemIcon({
  itemId,
  kind,
  refId,
  size = 24,
}: {
  itemId: string;
  kind: 'seed' | 'producer' | 'decor' | 'storageUpgrade';
  refId: string;
  size?: number;
}) {
  if (kind === 'seed') return <GoodIcon id={refId as GoodsId} size={size} />;
  if (itemId === 'windmill') return <WindmillIcon size={size} />;
  if (itemId === 'coop') return <Egg size={size} />;
  if (itemId === 'pasture') return <GoodIcon id="milk" size={size} />;
  if (kind === 'storageUpgrade') return <BarnIcon size={size} />;
  return <FlowerIcon size={size} />;
}

export function Store({ size, title }: IconProps) {
  return (
    <svg {...base(size, title)}>
      {title && <title>{title}</title>}
      <path d="M3.5 9.5l1.5-5h14l1.5 5" />
      <path d="M3.5 9.5a2.5 2.5 0 0 0 4.25 1.75A2.5 2.5 0 0 0 12 9.5a2.5 2.5 0 0 0 4.25 1.75A2.5 2.5 0 0 0 20.5 9.5" />
      <path d="M5 11.5V20h14v-8.5" />
      <path d="M9.5 20v-5h5v5" />
    </svg>
  );
}
