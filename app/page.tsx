'use client';

import { useEffect, useState } from 'react';

export default function Home() {
  const [backendStatus, setBackendStatus] = useState<string>('Checking...');
  const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8080';

  useEffect(() => {
    const checkBackend = async () => {
      try {
        const response = await fetch('/api/health');
        const data = await response.json();
        
        if (data.success) {
          setBackendStatus('✓ Connected to backend');
        } else {
          setBackendStatus(`✗ Backend error: ${data.error}`);
        }
      } catch (error) {
        setBackendStatus('✗ Failed to check backend');
        console.error('Health check error:', error);
      }
    };

    checkBackend();
  }, []);

  return (
    <main style={{ padding: '20px', fontFamily: 'Arial, sans-serif' }}>
      <h1>Onboarding Frontend</h1>
      <p>Frontend is running successfully in Docker with hot reload enabled.</p>
      <hr />
      <h2>Backend Configuration</h2>
      <p><strong>API Base URL:</strong> <code>{apiBaseUrl}</code></p>
      <p><strong>Backend Status:</strong> <code>{backendStatus}</code></p>
      <p style={{ marginTop: '20px', padding: '10px', backgroundColor: '#f0f0f0', borderRadius: '4px' }}>
        The frontend successfully reads the <code>NEXT_PUBLIC_API_BASE_URL</code> environment variable and can communicate with the backend.
      </p>
    </main>
  );
}
