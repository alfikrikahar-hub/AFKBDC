import React, { useState } from 'react';
import { Bike } from 'lucide-react';

interface ImageWithFallbackProps {
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export function ImageWithFallback({
  src,
  alt,
  className = '',
  fallbackLabel,
}: ImageWithFallbackProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#111315] text-[#6B7280] p-4 ${className}`}
        role="img"
        aria-label={alt}
      >
        <Bike className="w-7 h-7 opacity-60 mb-1.5 text-[#E07A2B]" />
        {fallbackLabel && <span className="text-[11px] text-center opacity-80">{fallbackLabel}</span>}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
