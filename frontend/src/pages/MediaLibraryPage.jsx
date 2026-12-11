import { useEffect, useState } from "react";
import { Alert, Button, Card, Col, Form, Modal, Row, Spinner } from "react-bootstrap";
import { FaSearch, FaTrash, FaUpload, FaDownload } from "react-icons/fa";
import AppLayout from "../components/AppLayout";
import PageHeader from "../components/PageHeader";
import { fetchMedia, uploadMedia, deleteMedia } from "../api/api";

function MediaLibraryPage({ theme, onToggleTheme, alert }) {
    const [media, setMedia] = useState([]);
    const [loading, setLoading] = useState(true);
    const [uploading, setUploading] = useState(false);
    const [error, setError] = useState("");
    const [search, setSearch] = useState("");
    const [preview, setPreview] = useState(null);

    async function load() {
        setLoading(true);
        setError("");
        try {
            const data = await fetchMedia();
            setMedia(Array.isArray(data) ? data : []);
        } catch (e) {
            setError(e.message || "Failed to load media.");
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => { load(); }, []);

    // Downscale large photos before upload so they stay MMS-friendly
    // (carriers cap attachments ~5MB) and MongoDB-friendly (<12MB).
    // PNGs keep their type (logos need transparency); JPEG/WebP → JPEG q0.85.
    async function prepareFile(file) {
        const isResizable =
            /^image\/(jpeg|png|webp)$/i.test(file.type || "") &&
            file.size > 1.5 * 1024 * 1024;
        if (!isResizable) return file;

        try {
            const bitmap = await createImageBitmap(file);
            const maxDim = 2048;
            const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
            if (scale >= 1) {
                bitmap.close();
                return file;
            }
            const w = Math.round(bitmap.width * scale);
            const h = Math.round(bitmap.height * scale);
            const canvas = document.createElement("canvas");
            canvas.width = w;
            canvas.height = h;
            canvas.getContext("2d").drawImage(bitmap, 0, 0, w, h);
            bitmap.close();

            const keepPng = file.type === "image/png";
            const blob = await new Promise((resolve) =>
                canvas.toBlob(resolve, keepPng ? "image/png" : "image/jpeg", 0.85)
            );
            if (!blob || blob.size >= file.size) return file;

            const ext = keepPng ? ".png" : ".jpg";
            const name = file.name.replace(/\.[^.]+$/, "") + ext;
            return new File([blob], name, { type: blob.type });
        } catch {
            return file;
        }
    }

    async function handleUpload(event) {
        const file = event.target.files?.[0];
        if (!file) return;
        setUploading(true);
        setError("");
        try {
            const prepared = await prepareFile(file);
            const reader = new FileReader();
            const base64 = await new Promise((resolve, reject) => {
                reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
                reader.onerror = reject;
                reader.readAsDataURL(prepared);
            });
            await uploadMedia(prepared.name, prepared.type || "application/octet-stream", base64);
            await load();
        } catch (e) {
            setError(e.message || "Upload failed.");
        } finally {
            setUploading(false);
            event.target.value = "";
        }
    }

    async function handleDelete(id) {
        if (!window.confirm("Delete this media file?")) return;
        try {
            await deleteMedia(id);
            setMedia((prev) => prev.filter((m) => m._id !== id));
        } catch (e) {
            setError(e.message || "Delete failed.");
        }
    }

    const apiUrl = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

    function isImage(m) {
        if (m.mimeType?.startsWith("image/")) return true;
        return /\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(m.filename || "");
    }

    const filtered = media.filter((m) => {
        const q = search.toLowerCase().trim();
        if (!q) return true;
        return (m.filename || "").toLowerCase().includes(q);
    });

    return (
        <AppLayout theme={theme} onToggleTheme={onToggleTheme}>
            <PageHeader title="Media Library" subtitle="Upload and manage media files for campaigns and emails." />
            {alert && <Alert variant={alert.variant}>{alert.message}</Alert>}
            {error && <Alert variant="danger">{error}</Alert>}

            <div className="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-3">
                <div className="d-flex align-items-center gap-2">
                    <FaSearch className="text-muted" />
                    <Form.Control
                        size="sm"
                        placeholder="Search by name or filename..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        style={{ maxWidth: 260 }}
                    />
                </div>
                <label className="btn btn-primary btn-sm" style={{ cursor: "pointer" }}>
                    <FaUpload className="me-2" />
                    {uploading ? "Uploading..." : "Upload File"}
                    <input
                        type="file"
                        style={{ display: "none" }}
                        disabled={uploading}
                        onChange={handleUpload}
                    />
                </label>
            </div>
            <p className="text-muted small mb-3">
                Photos over ~1.5MB are automatically resized to 2048px so they work as text (MMS)
                attachments and in email campaigns. Max file size 12MB.
            </p>

            {loading ? (
                <Spinner animation="border" />
            ) : filtered.length === 0 ? (
                <p className="text-muted">No media files found.</p>
            ) : (
                <Row className="g-3">
                    {filtered.map((m) => (
                        <Col md={3} key={m._id}>
                            <Card className="crm-card border-0">
                                <Card.Body className="p-2">
                                    {isImage(m) ? (
                                        <img
                                            src={`${apiUrl}/api/media/${m._id}/file`}
                                            alt={m.filename}
                                            onClick={() => setPreview(m)}
                                            style={{ width: "100%", height: 120, objectFit: "cover", borderRadius: 8, cursor: "zoom-in" }}
                                        />
                                    ) : (
                                        <button
                                            type="button"
                                            className="btn btn-sm btn-outline-secondary w-100 py-4 text-muted"
                                            onClick={() => setPreview(m)}
                                        >
                                            {m.mimeType}
                                        </button>
                                    )}
                                    <div className="small mt-2 text-truncate" title={m.filename}>{m.filename}</div>
                                    <div className="small text-muted">{(m.size / 1024).toFixed(1)} KB</div>
                                    <div className="d-flex gap-1 mt-2">
                                        <Button
                                            size="sm"
                                            variant="outline-primary"
                                            className="flex-fill"
                                            onClick={() => setPreview(m)}
                                        >
                                            View
                                        </Button>
                                        <Button
                                            size="sm"
                                            variant="outline-secondary"
                                            className="flex-fill"
                                            title="Use as app wallpaper"
                                            onClick={() => {
                                                localStorage.setItem("dps-backdrop", "custom");
                                                localStorage.setItem("dps-backdrop-media", m._id);
                                                window.location.reload();
                                            }}
                                        >
                                            Wallpaper
                                        </Button>
                                        <Button
                                            size="sm"
                                            variant="outline-secondary"
                                            className="flex-fill"
                                            title="Download file"
                                            href={`${apiUrl}/api/media/${m._id}/file?download=1`}
                                        >
                                            <FaDownload />
                                        </Button>
                                        <Button
                                            size="sm"
                                            variant="outline-danger"
                                            className="flex-fill"
                                            onClick={() => handleDelete(m._id)}
                                        >
                                            <FaTrash />
                                        </Button>
                                    </div>
                                </Card.Body>
                            </Card>
                        </Col>
                    ))}
                </Row>
            )}

            <Modal show={!!preview} onHide={() => setPreview(null)} centered size="lg">
                <Modal.Header closeButton>
                    <Modal.Title className="small text-truncate">{preview?.filename}</Modal.Title>
                </Modal.Header>
                <Modal.Body className="text-center">
                    {preview && isImage(preview) ? (
                        <>
                            <img
                                src={`${apiUrl}/api/media/${preview._id}/file`}
                                alt={preview.filename}
                                style={{ maxWidth: "100%", maxHeight: "70vh", borderRadius: 8 }}
                            />
                            <div className="mt-2">
                                <Button
                                    size="sm"
                                    variant="outline-primary"
                                    href={`${apiUrl}/api/media/${preview._id}/file?download=1`}
                                >
                                    <FaDownload className="me-1" /> Download
                                </Button>
                            </div>
                        </>
                    ) : preview ? (
                        <div>
                            <p className="text-muted">{preview.mimeType} — {(preview.size / 1024).toFixed(1)} KB</p>
                            <Button
                                variant="primary"
                                href={`${apiUrl}/api/media/${preview._id}/file`}
                                target="_blank"
                                rel="noreferrer"
                            >
                                Open / Download file
                            </Button>
                        </div>
                    ) : null}
                </Modal.Body>
            </Modal>
        </AppLayout>
    );
}

export default MediaLibraryPage;
