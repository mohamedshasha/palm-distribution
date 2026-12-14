import { useLiveQuery } from 'dexie-react-hooks';
import { Trash2, Undo2 } from 'lucide-react';
import { EmptyState } from '../components/Common';
import { useConfirm } from '../components/Dialog';
import { TopBar } from '../components/Layout';
import { productSubtitle } from '../components/ProductRow';
import { useToast } from '../components/Toast';
import { emptyTrash, purgeProduct, restoreProduct } from '../data/products';
import { db } from '../db/db';
import { formatDate } from '../lib/format';

export default function TrashPage() {
  const items = useLiveQuery(
    () => db.products.filter((p) => !p.isActive).toArray().then((l) => l.sort((a, b) => ((b.deletedAt ?? '') > (a.deletedAt ?? '') ? 1 : -1))),
    [],
  );
  const toast = useToast();
  const confirm = useConfirm();

  const purge = async (id: string, name: string) => {
    if (await confirm({ title: `حذف «${name}» نهائياً؟`, message: 'لا يمكن استعادة الصنف بعد ذلك.', confirmLabel: 'حذف نهائي', danger: true })) {
      await purgeProduct(id);
      toast('تم الحذف النهائي');
    }
  };
  const purgeAll = async () => {
    if (await confirm({ title: 'إفراغ سلة المحذوفات؟', message: `سيتم حذف ${items?.length} صنف نهائياً.`, confirmLabel: 'إفراغ', danger: true })) {
      const n = await emptyTrash();
      toast(`تم حذف ${n} صنف نهائياً`);
    }
  };

  return (
    <>
      <TopBar title="سلة المحذوفات" back />
      <main className="page">
        {items && items.length === 0 ? (
          <EmptyState icon={Trash2} title="السلة فارغة" text="الأصناف المحذوفة تُنقل هنا أولاً ويمكن استعادتها." />
        ) : (
          <>
            <div className="section-head">
              <span className="small muted">{items?.length ?? 0} صنف محذوف</span>
              {!!items?.length && (
                <button className="link-btn" style={{ color: 'var(--error)' }} onClick={purgeAll}>
                  إفراغ السلة
                </button>
              )}
            </div>
            <div className="list">
              {items?.map((p) => (
                <div className="prod-row" key={p.id}>
                  <span className="grow" style={{ paddingInlineStart: 8 }}>
                    <span className="name" style={{ display: 'block' }} dir="auto">
                      {p.name}
                    </span>
                    <span className="sub" style={{ display: 'block' }}>
                      {productSubtitle(p)} {p.deletedAt && `• حُذف ${formatDate(p.deletedAt)}`}
                    </span>
                  </span>
                  <button className="icon-btn" aria-label={`استعادة ${p.name}`} style={{ color: 'var(--primary)' }} onClick={() => restoreProduct(p.id).then(() => toast('تمت الاستعادة'))}>
                    <Undo2 size={20} />
                  </button>
                  <button className="icon-btn" aria-label={`حذف ${p.name} نهائياً`} style={{ color: 'var(--error)' }} onClick={() => purge(p.id, p.name)}>
                    <Trash2 size={20} />
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
      </main>
    </>
  );
}
