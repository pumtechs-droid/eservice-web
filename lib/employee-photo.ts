const employeePhotoPathPattern = /^staff-photos\/[A-Za-z0-9._-]+\.webp$/;

export function isEmployeePhotoPath(value: string) {
  return employeePhotoPathPattern.test(value);
}

export function isValidEmployeePhotoReference(value: string) {
  if (!value) return true;
  if (isEmployeePhotoPath(value)) return true;

  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function getEmployeePhotoSrc(value: string | null | undefined) {
  if (!value) return null;

  if (value.startsWith("staff-photos/")) {
    if (!isEmployeePhotoPath(value)) return null;
    return `/api/admin/hr/employee-photo?pathname=${encodeURIComponent(value)}`;
  }

  return value;
}
