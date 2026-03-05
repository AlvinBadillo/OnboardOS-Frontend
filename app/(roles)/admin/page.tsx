import AdminConsole from './_components/AdminConsole';

export default function AdminPage() {
  const backendBase =
    process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8080';
  const defaultUserId =
    process.env.NEXT_PUBLIC_DEV_USER_ID ||
    '11111111-1111-1111-1111-111111111111';

  return <AdminConsole backendBase={backendBase} defaultUserId={defaultUserId} />;
}
