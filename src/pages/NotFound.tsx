import { MapPinOff } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../components/Common';
import { TopBar } from '../components/Layout';

export default function NotFound() {
  return (
    <>
      <TopBar />
      <main className="page">
        <EmptyState icon={MapPinOff} title="الصفحة غير موجودة">
          <Link to="/" className="btn">
            العودة للرئيسية
          </Link>
        </EmptyState>
      </main>
    </>
  );
}
