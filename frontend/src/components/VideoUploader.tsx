
import { Upload, Video, X } from "lucide-react";
import { useRef } from "react";

interface Props {
  file: File | null;
  onChange: (file: File | null) => void;
}

export default function VideoUploader({
  file,
  onChange
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);

  function handleFile(selectedFile?: File) {
    if (!selectedFile) return;

    if (!selectedFile.type.startsWith("video/")) {
      alert("Please select a valid video file.");
      return;
    }

    onChange(selectedFile);
  }

  return (
    <div className="upload-section">
      <label className="field-label">Upload Video *</label>

      {file ? (
        <div className="file-preview">
          <Video size={27} />

          <div>
            <strong>{file.name}</strong>
            <span>
              {(file.size / (1024 * 1024)).toFixed(2)} MB
            </span>
          </div>

          <button
            type="button"
            className="remove-file"
            onClick={() => {
              onChange(null);
              if (inputRef.current) inputRef.current.value = "";
            }}
          >
            <X size={18} />
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="upload-box"
          onClick={() => inputRef.current?.click()}
        >
          <Upload size={28} />
          <strong>Click to upload video</strong>
          <span>MP4, MOV, WebM and other browser-supported formats</span>
        </button>
      )}

      <input
        ref={inputRef}
        hidden
        type="file"
        accept="video/*"
        onChange={event => handleFile(event.target.files?.[0])}
      />
    </div>
  );
}
