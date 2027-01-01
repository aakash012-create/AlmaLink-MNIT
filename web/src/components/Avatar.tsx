"use client";

import { useEffect, useState } from "react";
import { optimizeImageUrl } from "@/lib/mediaUrl";

export function Avatar({
  name,
  src,
  size = 36,
  round = false,
  className = "",
  style,
}: {
  name?: string;
  src?: string | null;
  size?: number;
  round?: boolean;
  className?: string;
  style?: React.CSSProperties;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [src]);

  const initials = (name || "M")
    .trim()
    .split(/\s+/)
    .map((s) => s[0] || "")
    .join("")
    .slice(0, 2)
    .toUpperCase() || "M";

  const showImage = Boolean(src && !failed);
  const borderRadius = round ? "50%" : undefined;

  if (showImage && src) {
    return (
      <img
        src={optimizeImageUrl(src, Math.max(160, size * 2))}
        alt={name || "Member avatar"}
        className={`avatar${className ? ` ${className}` : ""}`}
        style={{
          width: size,
          height: size,
          minWidth: size,
          objectFit: "cover",
          padding: 0,
          borderRadius,
          ...style,
        }}
        onError={() => setFailed(true)}
      />
    );
  }

  return (
    <div
      className={`avatar${className ? ` ${className}` : ""}`}
      style={{
        width: size,
        height: size,
        minWidth: size,
        fontSize: Math.max(11, Math.round(size * 0.36)),
        borderRadius,
        ...style,
      }}
      aria-label={name || "Member avatar"}
    >
      {initials}
    </div>
  );
}
