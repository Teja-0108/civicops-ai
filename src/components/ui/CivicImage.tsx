import { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { IssueCategory } from '../../types/civic';
import { CategoryIcon } from './Icons';

interface CivicImageProps {
  src: string;
  alt: string;
  className?: string;
  categoryFallback?: IssueCategory;
}

export function CivicImage({
  src,
  alt,
  className = 'w-full h-full object-cover',
  categoryFallback,
}: CivicImageProps) {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  if (hasError || !src) {
    return (
      <div
        role="img"
        aria-label={alt}
        className="w-full h-full min-h-32 bg-slate-100 text-slate-500 flex flex-col items-center justify-center gap-2 p-4 text-center"
      >
        {categoryFallback ? (
          <CategoryIcon category={categoryFallback} className="w-7 h-7 text-slate-400" />
        ) : (
          <ImageOff className="w-7 h-7 text-slate-400" aria-hidden="true" />
        )}
        <span className="text-xs font-medium text-slate-600 line-clamp-2">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={className}
    />
  );
}
