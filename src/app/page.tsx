export default function HomePage() {
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: '2rem', maxWidth: 720 }}>
      <h1>AI Resume Analyzer &amp; Job Description Optimizer</h1>
      <p>
        Backend API is active. Frontend UI is intentionally minimal pending your design template.
      </p>
      <ul>
        <li><code>GET /api/health</code></li>
        <li><code>POST /api/resumes/parse</code></li>
        <li><code>POST /api/jobs</code></li>
        <li><code>POST /api/analyze</code></li>
        <li><code>POST /api/rewrite</code></li>
        <li><code>POST /api/export</code> &amp; <code>GET /api/export/[rewriteId]?format=pdf|docx</code></li>
        <li><code>GET /api/metrics</code></li>
      </ul>
    </main>
  );
}
