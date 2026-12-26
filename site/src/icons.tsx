/** Drawn icons: one line weight, the colour of the text around them. */
interface IconProps {
  size?: number;
}

const base = (size = 20): Record<string, string | number> => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  'stroke-width': 1.7,
  'stroke-linecap': 'round',
  'stroke-linejoin': 'round',
  'aria-hidden': 'true',
});

export function Sprout({ size }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M12 21v-9" />
      <path d="M12 12c0-3.5-2.5-6-6.5-6C5.5 9.6 8 12 12 12z" />
      <path d="M12 9c0-3 2.2-5 5.8-5C17.8 7.2 15.7 9 12 9z" />
    </svg>
  );
}

export function Sun({ size }: IconProps) {
  return (
    <svg {...base(size)}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5 5l1.8 1.8M17.2 17.2 19 19M5 19l1.8-1.8M17.2 6.8 19 5" />
    </svg>
  );
}

export function Egg({ size }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M12 3c3.6 0 7 6 7 10.5a7 7 0 0 1-14 0C5 9 8.4 3 12 3z" />
    </svg>
  );
}

export function Basket({ size }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M3.5 10h17l-1.8 8.5a2 2 0 0 1-2 1.5H7.3a2 2 0 0 1-2-1.5z" />
      <path d="M8 10l4-6 4 6M9.5 10v6M14.5 10v6" />
    </svg>
  );
}

export function ArrowRight({ size }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M4.5 12h15M13.5 6l6 6-6 6" />
    </svg>
  );
}

export function Check({ size }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M4.5 12.5l5 5 10-11" />
    </svg>
  );
}

export function SeedBag({ size }: IconProps) {
  return (
    <svg {...base(size)}>
      <path d="M7 8.5h10l1.8 9.2a2 2 0 0 1-2 2.3H7.2a2 2 0 0 1-2-2.3z" />
      <path d="M8.5 8.5C8.5 5.5 10 4 12 4s3.5 1.5 3.5 4.5" />
      <path d="M9.5 14.5c1.5-1.8 3.5-1.8 5 0" />
    </svg>
  );
}

export function Branch({ size }: IconProps) {
  return (
    <svg {...base(size)}>
      <circle cx="6.5" cy="5.5" r="2.3" />
      <circle cx="6.5" cy="18.5" r="2.3" />
      <circle cx="17.5" cy="8" r="2.3" />
      <path d="M6.5 7.8v8.4M15.4 9.2c-3.4 1-6.2 2.6-8.9 5" />
    </svg>
  );
}
