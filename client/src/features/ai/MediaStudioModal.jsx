import { useCallback, useEffect, useRef, useState } from "react";
import Alert from "../../components/ui/Alert.jsx";
import Button from "../../components/ui/Button.jsx";
import Icon from "../../components/ui/Icon.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { generateAiMedia } from "./ai.api.js";
import { AI_IMAGE_TYPES, validateAiImageFiles } from "./ai.images.js";

const PRESET_PROMPTS = [
  {
    label: "Futuristic Gym",
    prompt: "A sleek, high-tech futuristic gym with glowing neon cyan accents, holographic workout displays, and premium exercise equipment",
  },
  {
    label: "YouTube Thumbnail",
    prompt: "A vibrant, high-contrast YouTube thumbnail for a gym workout video with dynamic lighting and bold composition space",
  },
  {
    label: "Cinematic Poster",
    prompt: "A dramatic, cinematic fitness poster featuring intense atmospheric gym lighting, depth of field, and high contrast details",
  },
  {
    label: "Motivational Poster",
    prompt: "A bold motivational gym poster with an inspiring workout aesthetic, dramatic shadow play, and clean background",
  },
  {
    label: "Professional Edit",
    prompt: "Enhance lighting, clarity, color balance, and professional studio aesthetic of this image while keeping key elements intact",
  },
];

const SIZE_OPTIONS = [
  { value: "1024x1024", label: "Square (1:1)" },
  { value: "1024x1792", label: "Portrait (9:16)" },
  { value: "1792x1024", label: "Landscape (16:9)" },
];

export function MediaStudioModal({ organizationId, conversationId, onClose, onGenerated }) {
  const [operation, setOperation] = useState("generate");
  const [prompt, setPrompt] = useState("");
  const [size, setSize] = useState("1024x1024");
  const [style, setStyle] = useState("vivid");
  const [quality, setQuality] = useState("standard");
  const [referenceImage, setReferenceImage] = useState(null);
  const [refError, setRefError] = useState("");

  const [status, setStatus] = useState("ready"); // ready | preparing | generating | processing | completed | failed
  const [statusText, setStatusText] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  const fileInputRef = useRef(null);
  const isGeneratingRef = useRef(false);

  const cleanupReferenceImage = useCallback(() => {
    if (referenceImage?.previewUrl) {
      URL.revokeObjectURL(referenceImage.previewUrl);
    }
  }, [referenceImage]);

  useEffect(() => {
    return () => {
      cleanupReferenceImage();
    };
  }, [cleanupReferenceImage]);

  const handleFileSelect = (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (!AI_IMAGE_TYPES.includes(file.type)) {
      setRefError("Select a valid JPEG, PNG, WEBP, or GIF image.");
      return;
    }

    const validationErr = validateAiImageFiles([], [file]);
    if (validationErr) {
      setRefError(validationErr);
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      cleanupReferenceImage();
      const previewUrl = URL.createObjectURL(file);
      setReferenceImage({
        file,
        name: file.name,
        size: file.size,
        mediaType: file.type,
        previewUrl,
        dataUrl: reader.result,
      });
      setRefError("");
    };
    reader.readAsDataURL(file);
  };

  const removeReferenceImage = () => {
    cleanupReferenceImage();
    setReferenceImage(null);
    setRefError("");
  };

  const executeGeneration = async () => {
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt || isGeneratingRef.current) return;

    if (operation === "edit" && !referenceImage) {
      setRefError("Please attach a reference image to perform an edit.");
      return;
    }

    isGeneratingRef.current = true;
    setStatus("preparing");
    setStatusText("Preparing media generation request...");
    setError("");
    setRefError("");
    setResult(null);

    const requestId = crypto.randomUUID();

    try {
      setStatus("generating");
      setStatusText("Generating media with AI model...");

      const payload = {
        requestId,
        conversationId: conversationId || undefined,
        operation,
        prompt: cleanPrompt,
        size,
        style: operation === "generate" ? style : undefined,
        quality: operation === "generate" ? quality : undefined,
        referenceImage: operation === "edit" && referenceImage ? {
          name: referenceImage.name,
          dataUrl: referenceImage.dataUrl,
        } : undefined,
      };

      setStatus("processing");
      setStatusText("Processing and rendering final image output...");

      const response = await generateAiMedia(organizationId, payload);

      setResult(response);
      setStatus("completed");
      setStatusText("Generation completed successfully!");

      if (typeof onGenerated === "function") {
        onGenerated(response);
      }
    } catch (err) {
      setStatus("failed");
      setError(err.message || "Failed to generate media. Please try again.");
    } finally {
      isGeneratingRef.current = false;
    }
  };

  const handleDownload = () => {
    if (!result?.b64Json) return;
    const link = document.createElement("a");
    link.href = `data:image/png;base64,${result.b64Json}`;
    link.download = `gymflow-media-${Date.now()}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleReset = () => {
    setResult(null);
    setStatus("ready");
    setError("");
    setStatusText("");
  };

  const busy = status === "preparing" || status === "generating" || status === "processing";

  return (
    <Modal
      description="Create or transform high-quality images and artwork powered by GymFlow Personal AI."
      onClose={busy ? () => {} : onClose}
      title="Personal AI Media Studio"
    >
      <div className="media-studio">
        {error && <Alert tone="danger">{error}</Alert>}

        {status === "completed" && result?.b64Json ? (
          <div className="media-studio__result-view">
            <div className="media-studio__result-preview">
              <img
                alt={result.revisedPrompt || prompt}
                src={`data:image/png;base64,${result.b64Json}`}
              />
            </div>
            {result.revisedPrompt && (
              <div className="media-studio__revised-prompt">
                <small>Revised prompt: {result.revisedPrompt}</small>
              </div>
            )}
            <div className="media-studio__result-actions">
              <Button onClick={handleDownload}>
                <Icon name="download" size={16} /> Download PNG
              </Button>
              <Button onClick={executeGeneration} variant="secondary">
                <Icon name="refresh" size={16} /> Regenerate
              </Button>
              <Button onClick={handleReset} variant="secondary">
                <Icon name="plus" size={16} /> Create Another
              </Button>
            </div>
          </div>
        ) : (
          <div className="media-studio__form">
            <div className="media-studio__mode-toggle">
              <button
                className={operation === "generate" ? "media-studio__mode-btn media-studio__mode-btn--active" : "media-studio__mode-btn"}
                disabled={busy}
                onClick={() => setOperation("generate")}
                type="button"
              >
                <Icon name="sparkles" size={16} /> Text-to-Image
              </button>
              <button
                className={operation === "edit" ? "media-studio__mode-btn media-studio__mode-btn--active" : "media-studio__mode-btn"}
                disabled={busy}
                onClick={() => setOperation("edit")}
                type="button"
              >
                <Icon name="edit" size={16} /> Image Transformation
              </button>
            </div>

            {operation === "edit" && (
              <div className="media-studio__ref-picker">
                <label className="form-field">
                  Reference Image
                  {refError && <small className="media-studio__ref-error">{refError}</small>}
                  {referenceImage ? (
                    <figure className="media-studio__ref-preview">
                      <img alt={`Reference: ${referenceImage.name}`} src={referenceImage.previewUrl} />
                      <figcaption>{referenceImage.name}</figcaption>
                      <button
                        aria-label="Remove reference image"
                        className="media-studio__ref-remove"
                        disabled={busy}
                        onClick={removeReferenceImage}
                        type="button"
                      >
                        <Icon name="close" size={14} />
                      </button>
                    </figure>
                  ) : (
                    <div className="media-studio__ref-dropzone" onClick={() => fileInputRef.current?.click()}>
                      <Icon name="image" size={24} />
                      <span>Click or drag image to transform</span>
                      <small>JPEG, PNG, WEBP, or GIF up to 4 MiB</small>
                    </div>
                  )}
                </label>
                <input
                  accept={AI_IMAGE_TYPES.join(",")}
                  className="sr-only"
                  disabled={busy}
                  onChange={handleFileSelect}
                  ref={fileInputRef}
                  type="file"
                />
              </div>
            )}

            <div className="media-studio__presets">
              <span className="media-studio__presets-label">Quick Presets:</span>
              <div className="media-studio__presets-list">
                {PRESET_PROMPTS.map((preset) => (
                  <button
                    className="media-studio__preset-chip"
                    disabled={busy}
                    key={preset.label}
                    onClick={() => setPrompt(preset.prompt)}
                    type="button"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="form-field">
              Prompt Description
              <textarea
                className="control"
                disabled={busy}
                maxLength={1000}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={
                  operation === "edit"
                    ? "Describe how you want to modify or transform the reference image..."
                    : "Describe the image you want to generate in detail..."
                }
                rows={3}
                value={prompt}
              />
              <small className="media-studio__char-count">{prompt.length} / 1000</small>
            </label>

            <div className="media-studio__options-grid">
              <label className="form-field">
                Dimensions / Aspect Ratio
                <select
                  className="control"
                  disabled={busy}
                  onChange={(e) => setSize(e.target.value)}
                  value={size}
                >
                  {SIZE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </label>

              {operation === "generate" && (
                <>
                  <label className="form-field">
                    Style
                    <select
                      className="control"
                      disabled={busy}
                      onChange={(e) => setStyle(e.target.value)}
                      value={style}
                    >
                      <option value="vivid">Vivid (Hyper-real, Dramatic)</option>
                      <option value="natural">Natural (Subtle, Authentic)</option>
                    </select>
                  </label>

                  <label className="form-field">
                    Quality
                    <select
                      className="control"
                      disabled={busy}
                      onChange={(e) => setQuality(e.target.value)}
                      value={quality}
                    >
                      <option value="standard">Standard</option>
                      <option value="hd">HD (High Detail)</option>
                    </select>
                  </label>
                </>
              )}
            </div>

            {busy && (
              <div className="media-studio__status-box">
                <span className="media-studio__spinner" />
                <span className="media-studio__status-text">{statusText}</span>
              </div>
            )}

            <div className="form-actions form-actions--flush">
              <Button disabled={busy} onClick={onClose} variant="secondary">
                Close
              </Button>
              <Button
                disabled={busy || !prompt.trim() || (operation === "edit" && !referenceImage)}
                onClick={executeGeneration}
              >
                <Icon name="sparkles" size={17} />
                {busy
                  ? "Processing..."
                  : operation === "edit" ? "Transform Image" : "Generate Image"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

export default MediaStudioModal;
