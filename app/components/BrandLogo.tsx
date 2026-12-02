import Image from "next/image";

type BrandLogoProps = {
  alt: string;
  className?: string;
};

export default function BrandLogo({
  alt,
  className,
}: BrandLogoProps) {
  return (
    <Image
      src="/logo.jpeg"
      width={640}
      height={640}
      alt={alt}
      className={className}
    />
  );
}
