import { useEffect, useMemo, useRef } from "react";

// Cloudinary upload widget (loaded by index.html), created on first use and
// reused afterwards. Calls onUpload(url) when an image finishes uploading.
export default function useUploadWidget(onUpload) {
  const widgetRef = useRef(null);
  const onUploadRef = useRef(onUpload);
  useEffect(() => {
    onUploadRef.current = onUpload;
  }, [onUpload]);

  return useMemo(
    () => ({
      open: () => {
        if (!widgetRef.current) {
          widgetRef.current = window.cloudinary.createUploadWidget(
            {
              cloudName: "dvml1uyhb",
              uploadPreset: "pigeonchat_image_upload",
            },
            (error, result) => {
              if (!error && result && result.event === "success") {
                onUploadRef.current(result.info.secure_url);
              }
            },
          );
        }
        widgetRef.current.open();
      },
    }),
    [],
  );
}
