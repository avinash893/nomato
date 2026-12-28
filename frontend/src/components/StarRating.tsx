import React, { useState } from "react";
import { BiSolidStar, BiStar } from "react-icons/bi";

interface StarRatingProps {
  value: number;
  onChange?: (rating: number) => void;
  size?: number;
  readOnly?: boolean;
  label?: string;
}

const StarRating: React.FC<StarRatingProps> = ({
  value,
  onChange,
  size = 20,
  readOnly = false,
  label,
}) => {
  const [hovered, setHovered] = useState(0);
  const display = hovered || value;

  return (
    <div
      className="inline-flex items-center gap-0.5"
      role={readOnly ? "img" : "radiogroup"}
      aria-label={label || `Rating: ${value} out of 5 stars`}
      onMouseLeave={() => setHovered(0)}
    >
      {[1, 2, 3, 4, 5].map((star) => {
        const filled = star <= display;
        if (readOnly) {
          return filled ? (
            <BiSolidStar key={star} size={size} className="text-amber-400" />
          ) : (
            <BiStar key={star} size={size} className="text-gray-300" />
          );
        }
        return (
          <button
            key={star}
            type="button"
            onClick={() => onChange?.(star)}
            onMouseEnter={() => setHovered(star)}
            aria-label={`${star} star${star > 1 ? "s" : ""}`}
            className="p-0.5 transition-transform hover:scale-110 active:scale-95 cursor-pointer"
          >
            {filled ? (
              <BiSolidStar size={size} className="text-amber-400" />
            ) : (
              <BiStar size={size} className="text-gray-300 hover:text-amber-300" />
            )}
          </button>
        );
      })}
    </div>
  );
};

export default StarRating;
