
import { ImagePlus, X } from "lucide-react";
import { useRef } from "react";

interface Props {
  file: File | null;
  onChange: (file: File | null) => void;
}

export default function ThumbnailUploader({
  file,
  onChange
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="upload-section">
      <label className="field-label">Custom Thumbnail</label>

      {file ? (
        <div className="thumbnail-preview">
          <img src={URL.createObjectURL(file)} alt="Thumbnail preview" />

          <button
            type="button"
            className="remove-thumbnail"
            onClick={() => {
              onChange(null);
              if (inputRef.current) inputRef.current.value = "";
            }}
          >
            <X size={16} />
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="upload-box thumbnail-box"
          onClick={() => inputRef.current?.click()}
        >
          <ImagePlus size={28} />
          <strong>Upload Thumbnail</strong>
          <span>JPG, PNG or WebP</span>
        </button>
      )}

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={event => {
          const selected = event.target.files?.[0];

          if (selected && !selected.type.startsWith("image/")) {
            alert("Please select a valid image.");
            return;
          }

          onChange(selected || null);
        }}
      />
    </div>
  );
}
