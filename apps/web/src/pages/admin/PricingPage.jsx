import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Popcorn, Power, Ticket, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/common/DataTable';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Form, SelectField, TextAreaField, TextField, useZodForm } from '@/components/common/Form';
import { ROOM_FORMATS, SEAT_TYPES, comboSchema, ticketPriceSchema } from '@/features/admin/schemas';
import { adminApi } from '@/lib/admin-api';
import { adminErrorText } from '@/lib/api-errors';
import { money } from '@/lib/format';

const SEAT_TYPE_LABELS = {
  standard: 'Ghế thường',
  vip: 'Ghế VIP',
  couple: 'Ghế đôi',
};

function PriceRuleForm({ rule, busy, onSave, onCancel }) {
  const methods = useZodForm(ticketPriceSchema, {
    defaultValues: {
      format: rule?.format || '2D',
      seatType: rule?.seatType || 'standard',
      priceAmount: rule?.priceAmount ?? '',
      status: rule?.isActive === false ? 'inactive' : 'active',
    },
  });

  return (
    <section className="panel admin-form-panel">
      <div className="form-heading">
        <h2>{rule ? `Cập nhật giá vé ${rule.format} · ${SEAT_TYPE_LABELS[rule.seatType]}` : 'Thêm / Cập nhật quy tắc giá vé'}</h2>
        <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>Đóng</Button>
      </div>
      <Form methods={methods} className="admin-form admin-form-two" onSubmit={onSave}>
        <SelectField
          name="format"
          label="Định dạng chiếu"
          disabled={Boolean(rule)}
          options={ROOM_FORMATS.map((fmt) => ({ value: fmt, label: fmt }))}
        />
        <SelectField
          name="seatType"
          label="Loại ghế"
          disabled={Boolean(rule)}
          options={SEAT_TYPES.map((type) => ({ value: type, label: SEAT_TYPE_LABELS[type] }))}
        />
        <TextField
          name="priceAmount"
          label="Giá vé (VND)"
          type="number"
          min="0"
          step="1000"
          inputMode="numeric"
          placeholder="Ví dụ: 75000"
        />
        <SelectField
          name="status"
          label="Trạng thái"
          options={[
            { value: 'active', label: 'Đang áp dụng' },
            { value: 'inactive', label: 'Ngừng áp dụng' },
          ]}
        />
        <div className="actions">
          <Button type="submit" disabled={busy}>
            {busy ? 'Đang lưu…' : rule ? 'Lưu giá vé' : 'Lưu quy tắc giá'}
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>Hủy</Button>
        </div>
      </Form>
    </section>
  );
}

function ComboForm({ combo, busy, onSave, onCancel }) {
  const methods = useZodForm(comboSchema, {
    defaultValues: {
      name: combo?.name || '',
      description: combo?.description || '',
      priceAmount: combo?.priceAmount ?? '',
      status: combo?.isActive === false ? 'inactive' : 'active',
    },
  });

  return (
    <section className="panel admin-form-panel">
      <div className="form-heading">
        <h2>{combo ? `Sửa combo “${combo.name}”` : 'Thêm combo mới'}</h2>
        <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>Đóng</Button>
      </div>
      <Form methods={methods} className="admin-form admin-form-two" onSubmit={onSave}>
        <TextField name="name" label="Tên combo" placeholder="Ví dụ: Combo đôi" />
        <TextField
          name="priceAmount"
          label="Giá bán (VND)"
          type="number"
          min="0"
          step="1000"
          inputMode="numeric"
          placeholder="Ví dụ: 85000"
        />
        <div className="admin-full-span">
          <TextAreaField name="description" label="Mô tả combo" placeholder="1 bắp lớn + 2 nước ngọt" rows={2} />
        </div>
        <SelectField
          name="status"
          label="Trạng thái"
          options={[
            { value: 'active', label: 'Đang bán' },
            { value: 'inactive', label: 'Ngừng bán' },
          ]}
        />
        <div className="actions">
          <Button type="submit" disabled={busy}>
            {busy ? 'Đang lưu…' : combo ? 'Lưu thay đổi' : 'Thêm combo'}
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>Hủy</Button>
        </div>
      </Form>
    </section>
  );
}

export function Component() {
  const client = useQueryClient();
  const [activeTab, setActiveTab] = useState('prices');
  const [formatFilter, setFormatFilter] = useState('all');
  const [comboStatusFilter, setComboStatusFilter] = useState('all');
  const [priceEditor, setPriceEditor] = useState(null);
  const [comboEditor, setComboEditor] = useState(null);
  const [localComboOverrides, setLocalComboOverrides] = useState({});
  const [confirmAction, setConfirmAction] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [warning, setWarning] = useState('');

  const pricesQuery = useQuery({
    queryKey: ['admin-ticket-prices'],
    queryFn: ({ signal }) => adminApi.listTicketPrices({ includeInactive: true }, signal),
    retry: false,
  });

  const combosQuery = useQuery({
    queryKey: ['admin-combos'],
    queryFn: ({ signal }) => adminApi.listCombos(signal),
    retry: false,
  });

  const visiblePrices = useMemo(() => {
    const list = pricesQuery.data || [];
    if (formatFilter === 'all') return list;
    return list.filter((item) => item.format === formatFilter);
  }, [pricesQuery.data, formatFilter]);

  const allCombos = useMemo(() => {
    const base = combosQuery.data || [];
    const byId = new Map(base.map((item) => [item.id, item]));
    for (const [id, override] of Object.entries(localComboOverrides)) {
      if (override === null) byId.delete(id);
      else byId.set(id, { ...(byId.get(id) || {}), ...override });
    }
    return [...byId.values()];
  }, [combosQuery.data, localComboOverrides]);

  const visibleCombos = useMemo(() => {
    if (comboStatusFilter === 'all') return allCombos;
    const expected = comboStatusFilter === 'active';
    return allCombos.filter((item) => (item.isActive ?? true) === expected);
  }, [allCombos, comboStatusFilter]);

  async function handleSavePrice(values) {
    setBusy(true);
    setNotice('');
    setWarning('');
    try {
      const isActive = values.status === 'active';
      if (priceEditor?.id) {
        await adminApi.updateTicketPrice(priceEditor.id, {
          priceAmount: Number(values.priceAmount),
          isActive,
        });
        setNotice(`Đã cập nhật giá vé ${values.format} · ${SEAT_TYPE_LABELS[values.seatType]}.`);
      } else {
        await adminApi.upsertTicketPrices([
          {
            format: values.format,
            seatType: values.seatType,
            priceAmount: Number(values.priceAmount),
            isActive,
          },
        ]);
        setNotice(`Đã lưu quy tắc giá vé ${values.format} · ${SEAT_TYPE_LABELS[values.seatType]}.`);
      }
      setPriceEditor(null);
      await client.invalidateQueries({ queryKey: ['admin-ticket-prices'] });
    } catch (error) {
      setWarning(adminErrorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function togglePriceActive(rule) {
    setBusy(true);
    setNotice('');
    setWarning('');
    try {
      const updated = await adminApi.updateTicketPrice(rule.id, { isActive: !rule.isActive });
      setNotice(
        updated.isActive
          ? `Đã bật quy tắc giá ${updated.format} · ${SEAT_TYPE_LABELS[updated.seatType]}.`
          : `Đã tắt quy tắc giá ${updated.format} · ${SEAT_TYPE_LABELS[updated.seatType]}.`,
      );
      await client.invalidateQueries({ queryKey: ['admin-ticket-prices'] });
    } catch (error) {
      setWarning(adminErrorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveCombo(values) {
    setBusy(true);
    setNotice('');
    setWarning('');
    try {
      const payload = {
        name: values.name,
        description: values.description || null,
        priceAmount: Number(values.priceAmount),
        isActive: values.status === 'active',
      };
      if (comboEditor?.id) {
        const updated = await adminApi.updateCombo(comboEditor.id, payload);
        setLocalComboOverrides((prev) => ({ ...prev, [updated.id]: updated }));
        setNotice(`Đã cập nhật combo “${updated.name}”.`);
      } else {
        const created = await adminApi.createCombo(payload);
        setLocalComboOverrides((prev) => ({ ...prev, [created.id]: created }));
        setNotice(`Đã thêm combo “${created.name}”.`);
      }
      setComboEditor(null);
      await client.invalidateQueries({ queryKey: ['admin-combos'] });
    } catch (error) {
      setWarning(adminErrorText(error, 'combo-save'));
    } finally {
      setBusy(false);
    }
  }

  async function executeConfirm() {
    if (!confirmAction) return;
    setBusy(true);
    setNotice('');
    setWarning('');
    try {
      if (confirmAction.type === 'combo-delete') {
        await adminApi.deleteCombo(confirmAction.combo.id);
        setLocalComboOverrides((prev) => ({ ...prev, [confirmAction.combo.id]: null }));
        setNotice(`Đã xóa combo “${confirmAction.combo.name}”.`);
        if (comboEditor?.id === confirmAction.combo.id) setComboEditor(null);
      } else if (confirmAction.type === 'combo-toggle') {
        const nextActive = !(confirmAction.combo.isActive ?? true);
        const updated = await adminApi.updateCombo(confirmAction.combo.id, { isActive: nextActive });
        setLocalComboOverrides((prev) => ({ ...prev, [updated.id]: updated }));
        setNotice(
          nextActive
            ? `Đã mở bán lại combo “${updated.name}”.`
            : `Đã ngừng bán combo “${updated.name}”.`,
        );
      }
      setConfirmAction(null);
      await client.invalidateQueries({ queryKey: ['admin-combos'] });
    } catch (error) {
      setWarning(adminErrorText(error, confirmAction.type === 'combo-delete' ? 'combo-delete' : 'combo-save'));
      setConfirmAction(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-page">
      <div className="admin-page-bar">
        <div className="admin-row-actions" role="tablist" aria-label="Cấu hình giá vé và combo">
          <Button
            type="button"
            role="tab"
            aria-selected={activeTab === 'prices'}
            variant={activeTab === 'prices' ? 'default' : 'outline'}
            onClick={() => {
              setActiveTab('prices');
              setNotice('');
              setWarning('');
            }}
          >
            <Ticket size={16} aria-hidden="true" /> Quy tắc giá vé
          </Button>
          <Button
            type="button"
            role="tab"
            aria-selected={activeTab === 'combos'}
            variant={activeTab === 'combos' ? 'default' : 'outline'}
            onClick={() => {
              setActiveTab('combos');
              setNotice('');
              setWarning('');
            }}
          >
            <Popcorn size={16} aria-hidden="true" /> Combo bắp nước
          </Button>
        </div>

        {activeTab === 'prices' ? (
          <Button
            type="button"
            onClick={() => {
              setPriceEditor({ id: null });
              setNotice('');
              setWarning('');
            }}
          >
            <Plus size={16} aria-hidden="true" /> Thêm / Cập nhật giá vé
          </Button>
        ) : (
          <Button
            type="button"
            onClick={() => {
              setComboEditor({ id: null });
              setNotice('');
              setWarning('');
            }}
          >
            <Plus size={16} aria-hidden="true" /> Thêm combo
          </Button>
        )}
      </div>

      {notice && <p className="notice" role="status">{notice}</p>}
      {warning && <p className="notice admin-warning" role="alert">{warning}</p>}

      {activeTab === 'prices' && (
        <>
          {priceEditor && (
            <PriceRuleForm
              key={priceEditor.id || 'new-price'}
              rule={priceEditor.id ? priceEditor : null}
              busy={busy}
              onSave={handleSavePrice}
              onCancel={() => setPriceEditor(null)}
            />
          )}

          {pricesQuery.isPending ? (
            <div className="panel"><p role="status">Đang tải bảng quy tắc giá vé…</p></div>
          ) : pricesQuery.isError ? (
            <div className="panel" role="alert">
              <p>{adminErrorText(pricesQuery.error)}</p>
              <Button type="button" variant="outline" onClick={() => pricesQuery.refetch()}>Thử lại</Button>
            </div>
          ) : (
            <DataTable
              rows={visiblePrices}
              rowKey={(rule) => rule.id}
              pageSize={10}
              searchPlaceholder="Tìm theo định dạng hoặc loại ghế"
              getSearchText={(rule) => `${rule.format} ${SEAT_TYPE_LABELS[rule.seatType] || rule.seatType}`}
              emptyMessage="Chưa có quy tắc giá vé nào."
              toolbar={(
                <label className="admin-filter">
                  Định dạng
                  <select
                    aria-label="Lọc giá vé theo định dạng"
                    value={formatFilter}
                    onChange={(event) => setFormatFilter(event.target.value)}
                  >
                    <option value="all">Tất cả</option>
                    {ROOM_FORMATS.map((fmt) => <option key={fmt} value={fmt}>{fmt}</option>)}
                  </select>
                </label>
              )}
              columns={[
                { id: 'format', header: 'Định dạng', cell: (rule) => <span className="badge blue">{rule.format}</span> },
                { id: 'seatType', header: 'Loại ghế', cell: (rule) => <strong>{SEAT_TYPE_LABELS[rule.seatType] || rule.seatType}</strong> },
                { id: 'priceAmount', header: 'Giá vé', cell: (rule) => <strong>{money(rule.priceAmount)}</strong> },
                {
                  id: 'status',
                  header: 'Trạng thái',
                  cell: (rule) => (
                    <span className={`badge ${rule.isActive ? 'blue' : 'gold'}`}>
                      {rule.isActive ? 'Đang áp dụng' : 'Ngừng áp dụng'}
                    </span>
                  ),
                },
                {
                  id: 'actions',
                  header: 'Thao tác',
                  cell: (rule) => (
                    <div className="admin-row-actions">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setPriceEditor(rule);
                          setNotice('');
                          setWarning('');
                        }}
                      >
                        <Pencil size={14} aria-hidden="true" /> Sửa
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => togglePriceActive(rule)}
                      >
                        <Power size={14} aria-hidden="true" />
                        {rule.isActive ? 'Tắt' : 'Bật'}
                      </Button>
                    </div>
                  ),
                },
              ]}
            />
          )}
        </>
      )}

      {activeTab === 'combos' && (
        <>
          {comboEditor && (
            <ComboForm
              key={comboEditor.id || 'new-combo'}
              combo={comboEditor.id ? allCombos.find((c) => c.id === comboEditor.id) : null}
              busy={busy}
              onSave={handleSaveCombo}
              onCancel={() => setComboEditor(null)}
            />
          )}

          {combosQuery.isPending ? (
            <div className="panel"><p role="status">Đang tải danh sách combo…</p></div>
          ) : combosQuery.isError ? (
            <div className="panel" role="alert">
              <p>{adminErrorText(combosQuery.error)}</p>
              <Button type="button" variant="outline" onClick={() => combosQuery.refetch()}>Thử lại</Button>
            </div>
          ) : (
            <DataTable
              rows={visibleCombos}
              rowKey={(combo) => combo.id}
              pageSize={8}
              searchPlaceholder="Tìm theo tên hoặc mô tả combo"
              getSearchText={(combo) => `${combo.name} ${combo.description || ''}`}
              emptyMessage="Chưa có combo nào phù hợp."
              toolbar={(
                <label className="admin-filter">
                  Trạng thái
                  <select
                    aria-label="Lọc combo theo trạng thái"
                    value={comboStatusFilter}
                    onChange={(event) => setComboStatusFilter(event.target.value)}
                  >
                    <option value="all">Tất cả</option>
                    <option value="active">Đang bán</option>
                    <option value="inactive">Ngừng bán</option>
                  </select>
                </label>
              )}
              columns={[
                { id: 'name', header: 'Tên combo', cell: (combo) => <strong>{combo.name}</strong> },
                { id: 'description', header: 'Mô tả', cell: (combo) => combo.description || '—' },
                { id: 'priceAmount', header: 'Giá bán', cell: (combo) => <strong>{money(combo.priceAmount)}</strong> },
                {
                  id: 'status',
                  header: 'Trạng thái',
                  cell: (combo) => (
                    <span className={`badge ${combo.isActive === false ? 'gold' : 'blue'}`}>
                      {combo.isActive === false ? 'Ngừng bán' : 'Đang bán'}
                    </span>
                  ),
                },
                {
                  id: 'actions',
                  header: 'Thao tác',
                  cell: (combo) => (
                    <div className="admin-row-actions">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setComboEditor(combo);
                          setNotice('');
                          setWarning('');
                        }}
                      >
                        <Pencil size={14} aria-hidden="true" /> Sửa
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => setConfirmAction({ type: 'combo-toggle', combo })}
                      >
                        <Power size={14} aria-hidden="true" />
                        {combo.isActive === false ? 'Mở bán' : 'Ngừng'}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setConfirmAction({ type: 'combo-delete', combo })}
                      >
                        <Trash2 size={14} aria-hidden="true" /> Xóa
                      </Button>
                    </div>
                  ),
                },
              ]}
            />
          )}
        </>
      )}

      <ConfirmDialog
        open={Boolean(confirmAction)}
        busy={busy}
        tone={confirmAction?.type === 'combo-delete' ? 'danger' : 'warning'}
        title={
          confirmAction?.type === 'combo-delete'
            ? `Xóa combo “${confirmAction?.combo?.name}”?`
            : confirmAction?.combo?.isActive === false
              ? `Mở bán lại combo “${confirmAction?.combo?.name}”?`
              : `Ngừng bán combo “${confirmAction?.combo?.name}”?`
        }
        description={
          confirmAction?.type === 'combo-delete'
            ? 'Combo đã có trong đơn đặt vé sẽ không thể xóa cứng mà cần chuyển sang Ngừng bán.'
            : confirmAction?.combo?.isActive === false
              ? 'Combo sẽ hiển thị trở lại trong luồng đặt vé.'
              : 'Combo ngừng bán sẽ không hiển thị cho khách hàng chọn thêm.'
        }
        confirmLabel={confirmAction?.type === 'combo-delete' ? 'Xóa combo' : 'Xác nhận'}
        onConfirm={executeConfirm}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
