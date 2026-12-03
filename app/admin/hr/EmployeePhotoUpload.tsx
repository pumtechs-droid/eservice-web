"use client";

import Image from "next/image";
import { upload } from "@vercel/blob/client";
import { useEffect, useRef, useState } from "react";
import { getEmployeePhotoSrc } from "@/lib/employee-photo";

const maximumSourceBytes = 10 * 1024 * 1024;
const maximumUploadBytes = 512 * 1024;

async function resizePhoto(file: File) {
  const image = await createImageBitmap(file);

  try {
    if (image.width * image.height > 40_000_000) {
      throw new Error("This image is too large to process.");
    }

    const size = 512;
    const scale = Math.max(size / image.width, size / image.height);
    const width = Math.round(image.width * scale);
    const height = Math.round(image.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;

    const context = canvas.getContext("2d");
    if (!context) throw new Error("Your browser cannot resize this image.");

    context.drawImage(
      image,
      (size - width) / 2,
      (size - height) / 2,
      width,
      height
    );

    const resized = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", 0.82)
    );
    if (!resized) throw new Error("The selected image could not be resized.");
    if (resized.size > maximumUploadBytes) {
      throw new Error("The resized photo is still too large. Choose a simpler image.");
    }

    return new File([resized], `staff-photo-${crypto.randomUUID()}.webp`, {
      type: "image/webp",
    });
  } finally {
    image.close();
  }
}

export default function EmployeePhotoUpload({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!previewUrl) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  async function uploadPhoto() {
    setError("");
    if (!file) {
      setError("Choose a photo first.");
      return;
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Choose a JPG, PNG or WebP image.");
      return;
    }
    if (file.size > maximumSourceBytes) {
      setError("Choose an image smaller than 10 MB.");
      return;
    }

    setUploading(true);
    try {
      const resized = await resizePhoto(file);
      const blob = await upload(
        `staff-photos/${resized.name}`,
        resized,
        {
          access: "private",
          handleUploadUrl: "/api/admin/hr/employee-photo/upload",
        }
      );

      onChange(blob.pathname);
      setPreviewUrl(URL.createObjectURL(resized));
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to upload the photo.");
    } finally {
      setUploading(false);
    }
  }

  const photoSrc = previewUrl ?? getEmployeePhotoSrc(value);

  return (
    <div className="employee-photo-upload">
      <input type="hidden" name="photoUrl" value={value} />
      {photoSrc ? (
        <Image
          className="employee-photo-preview"
          src={photoSrc}
          alt="Employee profile preview"
          width={72}
          height={72}
          unoptimized
        />
      ) : (
        <div className="employee-photo-preview employee-photo-placeholder" aria-hidden="true">
          Photo
        </div>
      )}
      <div className="employee-photo-controls">
        <label>
          Profile photo
          <input
            ref={fileInput}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setError("");
            }}
            disabled={uploading}
          />
        </label>
        <div className="workforce-action-row">
          <button type="button" onClick={uploadPhoto} disabled={!file || uploading}>
            {uploading ? "Resizing and uploading..." : "Upload photo"}
          </button>
          {value && (
            <button
              type="button"
              onClick={() => {
                onChange("");
                setPreviewUrl(null);
                setFile(null);
              }}
              disabled={uploading}
            >
              Remove photo
            </button>
          )}
        </div>
        <small>Images are center-cropped, resized to 512 × 512 and stored privately.</small>
        {error && <span role="alert">{error}</span>}
      </div>
    </div>
  );
}
