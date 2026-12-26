import React, { useState } from 'react';

interface LessonsMapperLogoProps {
  className?: string;
}

export const LessonsMapperLogo: React.FC<LessonsMapperLogoProps> = ({ className = '' }) => {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className={`inline-flex items-center gap-3.5 whitespace-nowrap shrink-0 select-none ${className}`}>
      <div className="w-[68px] h-[68px] rounded-2xl overflow-hidden border border-sky-400/35 bg-[#080F24] shadow-lg shadow-sky-500/10 shrink-0 flex items-center justify-center">
        {!imgFailed ? (
          <img
            src="/assets/aistudio/image_53b048d5.png"
            alt="Lessons mapper"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover scale-[1.08]"
          />
        ) : (
          <svg
            width="64"
            height="64"
            viewBox="0 0 118 66"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            role="img"
            aria-label="Lessons mapper"
          >
            <rect x="1.5" y="1.5" width="115" height="63" rx="14" fill="#0B1222" stroke="#38BDF8" strokeWidth="1.5" />
            <path
              d="M32 15.5C32 13.7 33.5 12.3 35.3 12.6C42 13.4 49.5 15.2 55 18.2V39.5C49.4 36.8 42.2 35.3 35.1 34.8C33.4 34.7 32 33.3 32 31.6V15.5Z"
              fill="#0F172A"
              stroke="#38BDF8"
              strokeWidth="1.6"
            />
            <path
              d="M78 15.5C78 13.7 76.5 12.3 74.7 12.6C68 13.4 60.5 15.2 55 18.2V39.5C60.6 36.8 67.8 35.3 74.9 34.8C76.6 34.7 78 33.3 78 31.6V15.5Z"
              fill="#0F172A"
              stroke="#38BDF8"
              strokeWidth="1.6"
            />
            <text
              x="59"
              y="55.5"
              textAnchor="middle"
              fill="#F0F9FF"
              fontSize="11.5"
              fontWeight="700"
              fontFamily="Outfit, Cairo, sans-serif"
            >
              Lessons mapper
            </text>
          </svg>
        )}
      </div>

      <span className="font-display text-xl font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0" dir="ltr">
        Lessons mapper
      </span>
    </div>
  );
};
