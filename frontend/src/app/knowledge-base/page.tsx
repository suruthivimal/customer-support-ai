"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { BookOpenIcon, SearchIcon, TrashIcon } from "@/components/Icons";
import { API_URL, clearToken, getToken } from "@/lib/api";
import {
  CATEGORIES,
  formatDate,
  KnowledgeChunkResult,
  KnowledgeDocument,
  User,
} from "@/lib/types";

export default function KnowledgeBasePage() {
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Upload state
  const [mode, setMode] = useState<"file" | "text">("file");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [textContent, setTextContent] = useState("");
  const [uploading, setUploading] = useState(false);
  const [reindexing, setReindexing] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [uploadSuccess, setUploadSuccess] = useState("");

  // Search state
  const [searchQuery, setSearchQuery] = useState("");
  const [searchCategory, setSearchCategory] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<KnowledgeChunkResult[] | null>(null);

  const loadKnowledgeBase = useCallback(async () => {
    const token = getToken();
    if (!token) {
      router.replace("/");
      return;
    }

    try {
      const userRes = await fetch(`${API_URL}/api/v1/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (userRes.status === 401 || userRes.status === 403) {
        clearToken();
        router.replace("/");
        return;
      }

      if (!userRes.ok) {
        throw new Error("Unable to verify user.");
      }

      const userData: User = await userRes.json();
      setUser(userData);

      if (userData.role !== "admin" && userData.role !== "agent") {
        setError("Only staff (admin or agent) can manage the Knowledge Base.");
        setLoading(false);
        return;
      }

      const docsRes = await fetch(`${API_URL}/api/v1/knowledge-base/documents`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!docsRes.ok) {
        throw new Error("Unable to load knowledge base documents.");
      }

      setDocuments(await docsRes.json());
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load data.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadKnowledgeBase();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadKnowledgeBase]);

  async function handleUpload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setUploadError("");
    setUploadSuccess("");

    const token = getToken();
    if (!token) {
      router.replace("/");
      return;
    }

    setUploading(true);
    try {
      let response: Response;

      if (mode === "file") {
        if (!file) {
          throw new Error("Please choose a .txt, .md, or .pdf file.");
        }
        const formData = new FormData();
        formData.append("title", title.trim());
        if (category) formData.append("category", category);
        formData.append("file", file);

        response = await fetch(`${API_URL}/api/v1/knowledge-base/documents`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: formData,
        });
      } else {
        response = await fetch(
          `${API_URL}/api/v1/knowledge-base/documents/text`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              title: title.trim(),
              category: category || null,
              content: textContent.trim(),
            }),
          }
        );
      }

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Upload failed.");
      }

      setUploadSuccess(
        `Indexed "${data.title}" (${data.chunk_count} chunks).`
      );
      setTitle("");
      setCategory("");
      setFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      setTextContent("");
      await loadKnowledgeBase();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(docId: number) {
    const token = getToken();
    if (!token) return;

    const response = await fetch(
      `${API_URL}/api/v1/knowledge-base/documents/${docId}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      }
    );

    if (response.ok) {
      await loadKnowledgeBase();
    } else {
      const data = await response.json().catch(() => ({}));
      setError(data.detail || "Unable to delete document.");
    }
  }

  async function handleReindex() {
    const token = getToken();
    if (!token) return;

    setReindexing(true);
    setUploadError("");
    setUploadSuccess("");
    try {
      const response = await fetch(`${API_URL}/api/v1/knowledge-base/reindex`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Reindex failed.");
      }
      setUploadSuccess(
        `Reindexed ${data.reindexed_documents} documents (${data.reindexed_chunks} chunks) using ${data.embedding_model}.`
      );
      await loadKnowledgeBase();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Reindex failed.");
    } finally {
      setReindexing(false);
    }
  }

  async function handleSearch(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!searchQuery.trim()) return;

    const token = getToken();
    if (!token) return;

    setSearching(true);
    try {
      const response = await fetch(`${API_URL}/api/v1/knowledge-base/search`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          query: searchQuery.trim(),
          category: searchCategory || null,
          top_k: 5,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        setSearchResults(data.results);
      }
    } finally {
      setSearching(false);
    }
  }

  if (loading) {
    return (
      <AppShell
        title="Knowledge Base & RAG"
        subtitle="Loading indexed policy documents..."
      >
        <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      </AppShell>
    );
  }

  if (error) {
    return (
      <AppShell title="Knowledge Base & RAG" user={user}>
        <div className="rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-xs">
          <p className="text-sm font-medium text-rose-600">{error}</p>
        </div>
      </AppShell>
    );
  }

  const isAdmin = user?.role === "admin";

  return (
    <AppShell
      title="Knowledge Base & RAG"
      subtitle="Upload company policies, chunk and embed documents, and test semantic retrieval."
      user={user}
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        {/* Upload / Add Policy Form */}
        <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">
              Add Policy Document
            </h2>
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => setMode("file")}
                className={`rounded-md px-2.5 py-1 transition ${
                  mode === "file"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600"
                }`}
              >
                Upload File
              </button>
              <button
                type="button"
                onClick={() => setMode("text")}
                className={`rounded-md px-2.5 py-1 transition ${
                  mode === "text"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600"
                }`}
              >
                Paste Text
              </button>
            </div>
          </div>

          <form onSubmit={handleUpload} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Document Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Refund & Return Policy"
                minLength={2}
                maxLength={200}
                required
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-3 focus:ring-indigo-100"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Category{" "}
                <span className="font-normal text-slate-400">(Optional)</span>
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500"
              >
                <option value="">General / All Categories</option>
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            {mode === "file" ? (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Policy File (.txt, .md, .pdf)
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,.md,.markdown,.pdf,.csv"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  required
                  className="w-full rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3.5 py-3 text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-indigo-700 hover:file:bg-indigo-100"
                />
              </div>
            ) : (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Policy Content
                </label>
                <textarea
                  value={textContent}
                  onChange={(e) => setTextContent(e.target.value)}
                  rows={6}
                  minLength={20}
                  required
                  placeholder="Paste markdown or plain text policy guidelines..."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-3 focus:ring-indigo-100"
                />
              </div>
            )}

            {uploadError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
                {uploadError}
              </div>
            )}

            {uploadSuccess && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-700">
                {uploadSuccess}
              </div>
            )}

            <button
              type="submit"
              disabled={uploading}
              className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-60"
            >
              {uploading ? "Chunking & Embedding..." : "Index Document"}
            </button>
          </form>
        </section>

        {/* Right Column: Semantic Search + Documents List */}
        <div className="space-y-6 lg:col-span-3">
          {/* Semantic Search Tester */}
          <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
            <h2 className="mb-3 text-base font-semibold text-slate-900">
              Test Semantic Retrieval
            </h2>
            <form
              onSubmit={handleSearch}
              className="flex flex-wrap gap-2.5 sm:flex-nowrap"
            >
              <div className="relative flex-1">
                <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Ask a policy question (e.g., How long do card refunds take?)"
                  className="w-full rounded-xl border border-slate-300 py-2 pl-10 pr-3 text-sm text-slate-900 outline-none focus:border-indigo-500"
                />
              </div>
              <select
                value={searchCategory}
                onChange={(e) => setSearchCategory(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700"
              >
                <option value="">All Categories</option>
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={searching}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
              >
                {searching ? "Searching..." : "Search"}
              </button>
            </form>

            {searchResults !== null && (
              <div className="mt-4 space-y-3">
                {searchResults.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No matching policy chunks found. Try uploading policy
                    documents first.
                  </p>
                ) : (
                  searchResults.map((chunk) => (
                    <div
                      key={chunk.chunk_id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                    >
                      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-indigo-700">
                          {chunk.document_title} · Chunk #{chunk.chunk_index + 1}
                        </span>
                        <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-indigo-700">
                          Score: {(chunk.score * 100).toFixed(1)}%
                        </span>
                      </div>
                      <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-700">
                        {chunk.content}
                      </p>
                    </div>
                  ))
                )}
              </div>
            )}
          </section>

          {/* Indexed Documents */}
          <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BookOpenIcon className="h-4 w-4 text-indigo-600" />
                <h2 className="text-base font-semibold text-slate-900">
                  Indexed Documents
                </h2>
              </div>
              <div className="flex items-center gap-2">
                {isAdmin && documents.length > 0 && (
                  <button
                    type="button"
                    disabled={reindexing}
                    onClick={() => void handleReindex()}
                    className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-60"
                  >
                    {reindexing ? "Reindexing..." : "Reindex All"}
                  </button>
                )}
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
                  {documents.length}{" "}
                  {documents.length === 1 ? "document" : "documents"}
                </span>
              </div>
            </div>

            {documents.length === 0 ? (
              <p className="rounded-xl bg-slate-50 p-6 text-center text-xs text-slate-500">
                No documents indexed yet. Upload policy files on the left to
                power RAG retrieval.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3.5"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-slate-900">
                          {doc.title}
                        </p>
                        {doc.category && (
                          <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                            {doc.category}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {doc.filename} · {doc.chunk_count} chunks ·{" "}
                        {doc.embedding_model} ({doc.embedding_dim}d) ·{" "}
                        {formatDate(doc.created_at)}
                      </p>
                    </div>

                    {isAdmin && (
                      <button
                        onClick={() => void handleDelete(doc.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-600 transition hover:bg-rose-50"
                      >
                        <TrashIcon className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  );
}
