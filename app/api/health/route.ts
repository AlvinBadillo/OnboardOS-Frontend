export async function GET() {
  const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8080';
  
  try {
    const response = await fetch(`${apiBaseUrl}/health`);
    const data = await response.json();
    
    return Response.json({
      success: true,
      backendUrl: apiBaseUrl,
      status: response.status,
      data: data,
    });
  } catch (error) {
    return Response.json(
      {
        success: false,
        backendUrl: apiBaseUrl,
        error: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}
