import { useState } from 'react';

interface CountryFlagBadgeProps {
  countryCode: string;
  className?: string;
}

export function CountryFlagBadge({ countryCode, className = 'h-3.5 w-5' }: CountryFlagBadgeProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const code = (countryCode || 'ID').trim().toUpperCase();

  if (code === 'ID') {
    return (
      <svg
        viewBox="0 0 30 20"
        aria-label="Bendera Indonesia"
        className={`shrink-0 rounded-[2px] ring-1 ring-white/25 ${className}`}
      >
        <rect width="30" height="10" fill="#ce1126" />
        <rect y="10" width="30" height="10" fill="#ffffff" />
      </svg>
    );
  }

  if (code === 'JP') {
    return (
      <svg
        viewBox="0 0 30 20"
        aria-label="Bendera Jepang"
        className={`shrink-0 rounded-[2px] ring-1 ring-white/25 ${className}`}
      >
        <rect width="30" height="20" fill="#ffffff" />
        <circle cx="15" cy="10" r="6" fill="#bc002d" />
      </svg>
    );
  }

  if (!imgFailed && /^[A-Z]{2}$/.test(code)) {
    return (
      <img
        src={`https://flagcdn.com/w40/${code.toLowerCase()}.png`}
        alt={`Bendera ${code}`}
        crossOrigin="anonymous"
        onError={() => setImgFailed(true)}
        className={`shrink-0 rounded-[2px] object-cover ring-1 ring-white/25 ${className}`}
      />
    );
  }

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-[2px] bg-slate-700 text-[9px] font-bold text-white ring-1 ring-white/25 ${className}`}
    >
      {code.slice(0, 2)}
    </span>
  );
}
