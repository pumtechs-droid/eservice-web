import Image from "next/image";

type BrandLogoProps = {
  alt: string;
  className?: string;
  preload?: boolean;
};

export default function BrandLogo({
  alt,
  className,
  preload,
}: BrandLogoProps) {
  return (
    <Image
      src="/logo.jpeg"
      width={640}
      height={640}
      alt={alt}
      className={className}
      preload={preload}
    />
  );
}
