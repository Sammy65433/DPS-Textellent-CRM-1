import { useEffect, useState } from "react";
import { Alert, Badge, Button, Card, Form, Spinner } from "react-bootstrap";
import {
  fetchContactDocuments,
  fetchMedia,
  linkClientAccount,
  sendDocumentToContact,
} from "../api/api";

const CRM_API = (import.meta.env.VITE_API_URL || "http://localhost:5002")
  .replace(/\/$/, "");

function formatSize(bytes) {
  const size = Number(bytes);
  return Number.isFinite(size) && size >= 0
    ? `${Math.ceil(size / 1024)} KB`
    : "Size unavailable";
}

function ContactDocuments({ contactId }) {
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [downloadingId, setDownloadingId] = useState(null);
  const [error, setError] = useState("");
  const [linkRequired, setLinkRequired] = useState(false);
  const [accountLinked, setAccountLinked] = useState(false);
  const [linking, setLinking] = useState(false);
  const [linkMessage, setLinkMessage] = useState("");
  const [mediaItems, setMediaItems] = useState([]);
  const [sendDoc, setSendDoc] = useState({
    mediaId: "",
    channel: "email",
    note: "",
    sending: false,
    message: "",
    shareUrl: "",
    error: "",
  });

  async function handleLinkClient() {
    if (!contactId || linking) return;
    setLinking(true);
    setLinkMessage("");
    setError("");
    try {
      const result = await linkClientAccount(contactId);
      setLinkMessage(result?.message || "Client account connected.");
      setAccountLinked(true);
      setLinkRequired(false);
      // reload documents now that the contact is linked
      const items = await fetchContactDocuments(contactId);
      setDocuments(items);
    } catch (requestError) {
      setError(requestError.message || "Could not connect client account.");
    } finally {
      setLinking(false);
    }
  }

  useEffect(() => {
    let active = true;

    setDocuments([]);
    setError("");
    setLinkRequired(false);
    setAccountLinked(false);
    setLinkMessage("");

    if (!contactId) {
      setLoading(false);
      return undefined;
    }

    setLoading(true);

    fetchMedia()
      .then((data) =>
        setMediaItems(
          (Array.isArray(data) ? data : []).filter(
            (m) => m && m._id && m.filename
          )
        )
      )
      .catch(() => setMediaItems([]));

    fetchContactDocuments(contactId)
      .then((result) => {
        if (active) {
          setDocuments(result);
          setAccountLinked(true);
        }
      })
      .catch((requestError) => {
        if (active) {
          const message = requestError.message || "Could not load documents.";
          setError(message);
          setLinkRequired(message.includes("no connected client account"));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [contactId]);

  async function handleDownload(item) {
  if (!contactId || !item?.id || downloadingId) return;

  setDownloadingId(item.id);
  setError("");

  try {
    const token = localStorage.getItem("token");
    if (!token) throw new Error("Staff login required.");

    const response = await fetch(
      `${CRM_API}/api/staff/contacts/${encodeURIComponent(contactId)}/documents/${encodeURIComponent(item.id)}/download`,
      {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }
    );

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.message || "Could not download document.");
    }

    const blob = await response.blob();
    const blobUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = blobUrl;
    anchor.download = String(item.original_name || "document").replace(
      /[/\\\r\n]/g,
      "_"
    );
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
  } catch (requestError) {
    setError(requestError.message || "Could not download document.");
  } finally {
    setDownloadingId(null);
  }
}

async function handleSendDocument() {
  if (!contactId || !sendDoc.mediaId || sendDoc.sending) return;

  setSendDoc((d) => ({ ...d, sending: true, error: "", message: "", shareUrl: "" }));

  try {
    const result = await sendDocumentToContact(contactId, {
      mediaId: sendDoc.mediaId,
      channel: sendDoc.channel,
      note: sendDoc.note,
    });

    setSendDoc((d) => ({
      ...d,
      sending: false,
      message: result?.message || "Document sent.",
      shareUrl: result?.shareUrl || "",
    }));
  } catch (requestError) {
    setSendDoc((d) => ({
      ...d,
      sending: false,
      error: requestError.message || "Could not send the document.",
    }));
  }
}

  return (
    <>
    <Card className="crm-card border-0 mb-3" data-tour="contacts-documents">
      <Card.Header className="card-header-clean d-flex justify-content-between">
        <span>Client Documents</span>
        <Badge bg="secondary">{documents.length}</Badge>
      </Card.Header>

      <Card.Body>
        <p className="text-muted small">
          Staff-only document list. Downloads are saved to your device.
        </p>

        {!contactId ? (
          <p className="text-muted mb-0">Select a contact.</p>
        ) : loading ? (
          <Spinner animation="border" size="sm" role="status">
            <span className="visually-hidden">Loading documents...</span>
          </Spinner>
        ) : (
          <>
            <div className="d-flex justify-content-between align-items-center gap-2 mb-2 flex-wrap">
              {accountLinked ? (
                <Badge bg="success">Client account connected</Badge>
              ) : (
                <Button
                  size="sm"
                  variant="outline-primary"
                  disabled={linking}
                  onClick={handleLinkClient}
                >
                  {linking ? "Connecting..." : "Connect client account"}
                </Button>
              )}
              <span className="text-muted small">
                {accountLinked
                  ? `${documents.length} uploaded document${documents.length === 1 ? "" : "s"} found.`
                  : "Link an existing client account by email to view uploads."}
              </span>
            </div>

            {linkRequired && (
              <Alert variant="info" role="alert">
                This contact does not have a connected DPS client account. Connect the account that uses this contact’s email address to see uploaded documents.
              </Alert>
            )}

            {error && !linkRequired && (
              <Alert variant="warning" role="alert">
                {error}
              </Alert>
            )}

            {linkMessage && (
              <Alert variant="success" role="status">
                {linkMessage}
              </Alert>
            )}

            {!error && documents.length === 0 && (
              <p className="text-muted mb-0">No documents have been uploaded by this client yet.</p>
            )}

            {documents.length > 0 && (
              <ul className="list-unstyled mb-0">
                {documents.map((item) => (
                  <li
                    key={item.id}
                    className="border-bottom py-2 d-flex justify-content-between align-items-center gap-2"
                  >
                    <div>
                      <div className="fw-semibold">{item.original_name}</div>
                      <div className="text-muted small">
                        {item.mime_type} · {formatSize(item.file_size)} ·{" "}
                        {item.created_at
                          ? new Date(item.created_at).toLocaleString()
                          : "Date unavailable"}
                      </div>
                    </div>

                    <div className="d-flex gap-1">
                      <Button
                        size="sm"
                        variant="outline-primary"
                        disabled={Boolean(downloadingId)}
                        onClick={() => handleDownload(item)}
                      >
                        {downloadingId === item.id
                          ? "Downloading..."
                          : "Download"}
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}

        {contactId && mediaItems.length > 0 && (
          <div className="border-top pt-3 mt-3">
            <h2 className="h6 mb-1">Send a document to this client</h2>
            <p className="text-muted small mb-2">
              Documents are sent by email: attach the file directly, or email a
              secure portal-style download link that expires in 7 days.
            </p>

            <Form.Group className="mb-2">
              <Form.Label className="small fw-semibold">Document</Form.Label>
              <Form.Select
                size="sm"
                value={sendDoc.mediaId}
                onChange={(e) =>
                  setSendDoc((d) => ({ ...d, mediaId: e.target.value }))
                }
              >
                <option value="">Choose a file from the media library…</option>
                {mediaItems.map((m) => (
                  <option key={m._id} value={m._id}>
                    {m.filename}
                  </option>
                ))}
              </Form.Select>
            </Form.Group>

            <Form.Group className="mb-2">
              <Form.Label className="small fw-semibold">Send via</Form.Label>
              <Form.Select
                size="sm"
                value={sendDoc.channel}
                onChange={(e) =>
                  setSendDoc((d) => ({ ...d, channel: e.target.value }))
                }
              >
                <option value="email">Email (file attached)</option>
                <option value="link">Portal link (secure download link by email)</option>
              </Form.Select>
            </Form.Group>

            <Form.Group className="mb-2">
              <Form.Label className="small fw-semibold">
                Note to client (optional)
              </Form.Label>
              <Form.Control
                as="textarea"
                rows={2}
                size="sm"
                maxLength={500}
                value={sendDoc.note}
                onChange={(e) =>
                  setSendDoc((d) => ({ ...d, note: e.target.value }))
                }
                placeholder="e.g. Your signed engagement letter is attached."
              />
            </Form.Group>

            {sendDoc.error && (
              <Alert variant="danger" className="py-1 px-2 small mb-2">
                {sendDoc.error}
              </Alert>
            )}
            {sendDoc.message && (
              <Alert variant="success" className="py-1 px-2 small mb-2">
                {sendDoc.message}
                {sendDoc.shareUrl && (
                  <div className="mt-1">
                    <Form.Control
                      readOnly
                      size="sm"
                      value={sendDoc.shareUrl}
                      onFocus={(e) => e.target.select()}
                    />
                  </div>
                )}
              </Alert>
            )}

            <Button
              size="sm"
              variant="primary"
              disabled={!sendDoc.mediaId || sendDoc.sending}
              onClick={handleSendDocument}
            >
              {sendDoc.sending ? "Sending..." : "Send document"}
            </Button>
          </div>
        )}
      </Card.Body>
    </Card>
  </>
  );
}

export default ContactDocuments;
