import { ImageResponse } from "next/og";
import { getEnvBrand } from "@/lib/brand";

export const size = { width: 64, height: 64 };
export const contentType = "image/png";

/** Favicon generated from the owner's monogram, so it changes with OWNER_NAME. */
export default function Icon() {
  const { initials } = getEnvBrand();
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 32,
        background: "#f25c12",
        color: "#ffffff",
        fontSize: initials.length > 1 ? 28 : 40,
        fontWeight: 600,
      }}
    >
      {initials}
    </div>,
    size,
  );
}
