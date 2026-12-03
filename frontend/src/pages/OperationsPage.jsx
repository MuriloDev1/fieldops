import { useState, useEffect } from 'react';
import { DataTable } from '../shared/components/DataTable';
import { ModalDrawer } from '../shared/components/ModalDrawer';
import { StatusBadge } from '../shared/components/StatusBadge';
import {
  inspectionsApi,
  clientsApi,
  sitesApi,
  equipmentApi,
  templatesApi,
  usersApi,
  reviewsApi
} from '../core/services/api';
import { InspectionTimeline } from '../shared/components/InspectionTimeline';
import { Plus, CheckCircle2, XCircle, Play, Send } from 'lucide-react';
import { useToast } from '../core/context/ToastContext';
import { INSPECTION_STATUS_LABELS, getPriorityConfig } from '../core/utils/statusMaps';

export const OperationsPage = () => {
  const toast = useToast();
  const [inspections, setInspections] = useState([]);
  const [clients, setClients] = useState([]);
  const [sites, setSites] = useState([]);
  const [equipmentList, setEquipmentList] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [technicians, setTechnicians] = useState([]);
  const [loading, setLoading] = useState(false);

  // Drawers & Modals
  const [isNewDrawerOpen, setIsNewDrawerOpen] = useState(false);
  const [selectedInspection, setSelectedInspection] = useState(null);
  const [checklistAnswers, setChecklistAnswers] = useState({});
  const [reviewReason, setReviewReason] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [showCancelBox, setShowCancelBox] = useState(false);
  const [isReviewing, setIsReviewing] = useState(false);

  // Form State
  const [formData, setFormData] = useState({
    clientId: '',
    siteId: '',
    equipmentId: '',
    templateId: '',
    technicianId: '',
    scheduledDate: new Date().toISOString().split('T')[0],
    priority: 'MEDIUM',
    notes: '',
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const [inspRes, cliRes, siteRes, eqRes, tmplRes, usrRes] = await Promise.all([
        inspectionsApi.getAll(),
        clientsApi.getAll(),
        sitesApi.getAll(),
        equipmentApi.getAll(),
        templatesApi.getAll(),
        usersApi.getAll(),
      ]);

      setInspections(Array.isArray(inspRes) ? inspRes : []);
      if (Array.isArray(cliRes)) {
        setClients(cliRes);
        if (!formData.clientId && cliRes[0]) {
          setFormData((prev) => ({ ...prev, clientId: cliRes[0].id }));
        }
      }
      if (Array.isArray(siteRes)) setSites(siteRes);
      if (Array.isArray(eqRes)) setEquipmentList(eqRes);
      if (Array.isArray(tmplRes)) {
        setTemplates(tmplRes);
        if (!formData.templateId && tmplRes[0]) {
          setFormData((prev) => ({ ...prev, templateId: tmplRes[0].id }));
        }
      }
      if (Array.isArray(usrRes)) {
        const techs = usrRes.filter((u) => u.role === 'TECHNICIAN' || u.role === 'SUPERVISOR');
        setTechnicians(techs.length > 0 ? techs : usrRes);
        const defaultTech = usrRes.find((u) => u.role === 'TECHNICIAN') || techs[0];
        if (!formData.technicianId && defaultTech) {
          setFormData((prev) => ({ ...prev, technicianId: defaultTech.id }));
        }
      }
    } catch (err) {
      console.error('Erro ao carregar operações do banco:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Filter sites by selected client
  const filteredSites = sites.filter((s) => (s.clientId || s.customerId) === formData.clientId);

  // Filter equipment by selected site
  const filteredEquipment = equipmentList.filter(
    (e) => (e.siteId || e.locationId) === formData.siteId
  );

  const handleOpenInspection = async (row) => {
    setSelectedInspection(row);
    setReviewReason('');
    setCancelReason('');
    setShowCancelBox(false);
    try {
      const detail = await inspectionsApi.getById(row.id);
      if (detail) {
        setSelectedInspection(detail);
        const initialAnswers = {};
        const respMap = {};
        (detail.responses || []).forEach((r) => {
          respMap[r.inspectionItemId] = r;
        });
        (detail.items || []).forEach((item) => {
          const existingResp = respMap[item.id];
          const isNonConforming = existingResp?.conformity === 'NON_CONFORMING' || existingResp?.valueBoolean === false;
          initialAnswers[item.id] = {
            compliant: !isNonConforming,
            observation: existingResp?.observation || item.observation || '',
            answerJson: isNonConforming ? 'NON_CONFORM' : 'CONFORM',
          };
        });
        setChecklistAnswers(initialAnswers);
      }
    } catch (err) {
      console.error('Erro ao carregar detalhes da inspeção do banco:', err);
    }
  };

  const handleCreateInspection = async (e) => {
    e.preventDefault();
    if (!formData.clientId || !formData.siteId) {
      toast.error('Selecione ao menos o Cliente e o Local.');
      return;
    }

    try {
      const payload = {
        clientId: formData.clientId,
        siteId: formData.siteId,
        equipmentId: formData.equipmentId || null,
        templateId: formData.templateId || null,
        technicianId: formData.technicianId || null,
        scheduledDate: formData.scheduledDate,
        priority: formData.priority,
        notes: formData.notes,
      };

      const created = await inspectionsApi.create(payload);
      setInspections((prev) => [created, ...prev]);
      setIsNewDrawerOpen(false);
      toast.success('Inspeção agendada com sucesso com checklist vinculado!');
    } catch (err) {
      toast.error('Erro ao agendar inspeção: ' + (err.message || 'Verifique os dados'));
    }
  };

  const handleStartInspection = async (id) => {
    try {
      const updated = await inspectionsApi.start(id);
      setInspections((prev) => prev.map((item) => (item.id === id ? updated : item)));
      setSelectedInspection(updated);
      const initialAnswers = {};
      (updated.items || []).forEach((item) => {
        initialAnswers[item.id] = {
          compliant: item.compliant !== null && item.compliant !== undefined ? item.compliant : true,
          observation: item.observation || '',
          answerJson: item.answerJson || 'CONFORM',
        };
      });
      setChecklistAnswers(initialAnswers);
    } catch (err) {
      toast.error('Erro ao iniciar: ' + err.message);
    }
  };

  const handleSubmitInspection = async (id) => {
    try {
      setIsReviewing(true);
      const items = selectedInspection?.items || [];
      for (const item of items) {
        const ans = checklistAnswers[item.id] || { compliant: true, observation: '' };
        if (!ans.compliant && (!ans.observation || !ans.observation.trim())) {
          toast.error(`O item "${item.itemTitle || item.title || item.prompt}" foi marcado como Não Conforme e exige observação técnica (RN-038).`);
          setIsReviewing(false);
          return;
        }
      }
      const answersPayload = items.map((item) => {
        const ans = checklistAnswers[item.id] || { compliant: true, observation: '' };
        return {
          inspectionItemId: item.id,
          snapshotItemId: item.id,
          valueBoolean: ans.compliant,
          valueText: ans.compliant ? 'Sim' : 'Não',
          conformity: ans.compliant ? 'CONFORMING' : 'NON_CONFORMING',
          answerJson: ans.compliant ? 'CONFORM' : 'NON_CONFORM',
          compliant: ans.compliant,
          observation: ans.observation || '',
          answeredAtDevice: new Date().toISOString(),
        };
      });
      const updated = await inspectionsApi.submit(id, { answers: answersPayload });
      setInspections((prev) => prev.map((item) => (item.id === id ? updated : item)));
      setSelectedInspection(updated);
      toast.success('Checklist enviado para revisão do supervisor!');
    } catch (err) {
      toast.error('Erro ao submeter checklist: ' + (err?.response?.data?.message || err.message));
    } finally {
      setIsReviewing(false);
    }
  };

  const handleBeginReview = async (id) => {
    try {
      setIsReviewing(true);
      const updated = await reviewsApi.beginReview(id);
      if (updated) {
        setSelectedInspection((prev) => ({ ...prev, ...updated, status: 'UNDER_REVIEW' }));
        setInspections((prev) => prev.map((item) => (item.id === id ? { ...item, status: 'UNDER_REVIEW' } : item)));
        toast.info('Revisão técnica iniciada.');
      }
    } catch (err) {
      toast.error('Erro ao iniciar revisão: ' + (err?.response?.data?.message || err.message));
    } finally {
      setIsReviewing(false);
    }
  };

  const handleCancelInspection = async (id) => {
    if (!cancelReason || !cancelReason.trim()) {
      toast.error('A justificativa é obrigatória para cancelar uma inspeção (RN-029).');
      return;
    }
    try {
      setIsReviewing(true);
      const updated = await inspectionsApi.cancel(id, cancelReason.trim());
      setInspections((prev) => prev.map((item) => (item.id === id ? updated : item)));
      setSelectedInspection(updated);
      setShowCancelBox(false);
      setCancelReason('');
      toast.success('Inspeção cancelada com registro de auditoria.');
    } catch (err) {
      toast.error('Erro ao cancelar inspeção: ' + (err?.response?.data?.message || err.message));
    } finally {
      setIsReviewing(false);
    }
  };

  const handleApprove = async (id) => {
    try {
      setIsReviewing(true);
      await reviewsApi.approve(id, reviewReason || 'Inspeção conforme, aprovada pelo supervisor.');
      toast.success('Inspeção APROVADA com sucesso!');
      setSelectedInspection(null);
      loadData();
    } catch (err) {
      toast.error('Erro ao aprovar: ' + err.message);
    } finally {
      setIsReviewing(false);
    }
  };

  const handleReject = async (id) => {
    if (!reviewReason) {
      toast.error('O motivo da reprovação é obrigatório segundo a regra de conformidade.');
      return;
    }
    try {
      setIsReviewing(true);
      await reviewsApi.reject(id, reviewReason);
      toast.success('Inspeção REPROVADA e devolvida para correção.');
      setSelectedInspection(null);
      loadData();
    } catch (err) {
      toast.error('Erro ao reprovar: ' + err.message);
    } finally {
      setIsReviewing(false);
    }
  };

  const columns = [
    {
      header: 'Código',
      key: 'id',
      render: (val) => (
        <span style={{ fontFamily: 'monospace', fontWeight: 600, color: '#2d7df1' }}>
          {val ? (val.length > 8 ? val.substring(0, 8) + '...' : val) : '-'}
        </span>
      ),
    },
    {
      header: 'Modelo de Checklist',
      key: 'templateTitle',
      render: (val, row) => (
        <div>
          <strong style={{ color: '#1d2736', display: 'block' }}>{val || row.templateVersionTitle || row.title || 'Checklist Padrão'}</strong>
          <small style={{ color: '#627087' }}>{row.clientName} • {row.siteName}</small>
        </div>
      ),
    },
    {
      header: 'Equipamento',
      key: 'equipmentName',
      render: (val, row) => (
        <div>
          <span>{val || 'Inspeção de Área'}</span>
          {row.equipmentQrCode && (
            <span style={{ display: 'block', fontSize: '0.75rem', color: '#627087' }}>
              QR: {row.equipmentQrCode}
            </span>
          )}
        </div>
      ),
    },
    {
      header: 'Técnico Responsável',
      key: 'technicianName',
      render: (val) => val || <span style={{ color: '#627087', fontStyle: 'italic' }}>Não atribuído</span>,
    },
    {
      header: 'Data Prevista',
      key: 'scheduledDate',
      render: (val, row) => val || (row.scheduledFor ? row.scheduledFor.substring(0, 10) : '-'),
    },
    {
      header: 'Prioridade',
      key: 'priority',
      render: (val) => {
        const p = getPriorityConfig(val);
        return (
          <span
            style={{
              padding: '0.2rem 0.6rem',
              borderRadius: '9999px',
              fontSize: '0.75rem',
              fontWeight: 600,
              color: p.color,
              backgroundColor: p.bg,
            }}
          >
            {p.label}
          </span>
        );
      },
    },
    {
      header: 'Status',
      key: 'status',
      render: (val) => {
        let badgeStatus = 'Pendente';
        if (val === 'IN_PROGRESS') badgeStatus = 'Atrasado';
        if (val === 'SUBMITTED' || val === 'UNDER_REVIEW') badgeStatus = 'Em Revisão';
        if (val === 'APPROVED') badgeStatus = 'OK';
        if (val === 'REJECTED') badgeStatus = 'Crítico';
        if (val === 'CANCELLED' || val === 'CANCELED') badgeStatus = 'Desativado';
        return <StatusBadge status={badgeStatus} />;
      },
    },
  ];

  return (
    <>
      <div className="page-title-wrap" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1>Operações & Inspeções em Campo</h1>
          <p>Ciclo completo de agendamento, checklists imutáveis e auditoria de campo.</p>
        </div>

        <button
          type="button"
          onClick={() => setIsNewDrawerOpen(true)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            backgroundColor: '#0d3f85',
            color: '#fff',
            border: 'none',
            borderRadius: '6px',
            padding: '0.625rem 1.25rem',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          <Plus size={18} />
          Agendar Inspeção
        </button>
      </div>

      <DataTable
        loading={loading}
        title="Inspeções Registradas"
        columns={columns}
        data={inspections}
        totalCount={inspections.length}
        currentPage={1}
        onRowAction={handleOpenInspection}
      />

      {/* Modal Drawer: Agendar Nova Inspeção */}
      <ModalDrawer
        isOpen={isNewDrawerOpen}
        onClose={() => setIsNewDrawerOpen(false)}
        title="Agendar Nova Inspeção"
      >
        <form onSubmit={handleCreateInspection} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.875rem', color: '#586779', marginBottom: '0.35rem' }}>
              Cliente *
            </label>
            <select
              required
              value={formData.clientId}
              onChange={(e) => {
                const cId = e.target.value;
                setFormData((prev) => ({ ...prev, clientId: cId, siteId: '', equipmentId: '' }));
              }}
              style={{
                width: '100%',
                padding: '0.625rem',
                backgroundColor: '#f7f9fc',
                border: '1px solid #dfe7f1',
                borderRadius: '6px',
                color: '#1d2736',
              }}
            >
              <option value="">Selecione o cliente...</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.875rem', color: '#586779', marginBottom: '0.35rem' }}>
              Local / Planta *
            </label>
            <select
              required
              value={formData.siteId}
              onChange={(e) => {
                const sId = e.target.value;
                setFormData((prev) => ({ ...prev, siteId: sId, equipmentId: '' }));
              }}
              style={{
                width: '100%',
                padding: '0.625rem',
                backgroundColor: '#f7f9fc',
                border: '1px solid #dfe7f1',
                borderRadius: '6px',
                color: '#1d2736',
              }}
            >
              <option value="">Selecione a planta...</option>
              {filteredSites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.city || 'Principal'})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.875rem', color: '#586779', marginBottom: '0.35rem' }}>
              Equipamento Alvo (Opcional se for inspeção predial)
            </label>
            <select
              value={formData.equipmentId}
              onChange={(e) => setFormData((prev) => ({ ...prev, equipmentId: e.target.value }))}
              style={{
                width: '100%',
                padding: '0.625rem',
                backgroundColor: '#f7f9fc',
                border: '1px solid #dfe7f1',
                borderRadius: '6px',
                color: '#1d2736',
              }}
            >
              <option value="">Nenhum (Inspeção geral da planta)</option>
              {filteredEquipment.map((eq) => (
                <option key={eq.id} value={eq.id}>
                  {eq.name} {eq.qrCode ? `[${eq.qrCode}]` : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.875rem', color: '#586779', marginBottom: '0.35rem' }}>
              Modelo de Checklist *
            </label>
            <select
              value={formData.templateId}
              onChange={(e) => setFormData((prev) => ({ ...prev, templateId: e.target.value }))}
              style={{
                width: '100%',
                padding: '0.625rem',
                backgroundColor: '#f7f9fc',
                border: '1px solid #dfe7f1',
                borderRadius: '6px',
                color: '#1d2736',
              }}
            >
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
              {templates.length === 0 && <option value="">Checklist Padrão da Operação</option>}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.875rem', color: '#586779', marginBottom: '0.35rem' }}>
              Técnico Responsável
            </label>
            <select
              value={formData.technicianId}
              onChange={(e) => setFormData((prev) => ({ ...prev, technicianId: e.target.value }))}
              style={{
                width: '100%',
                padding: '0.625rem',
                backgroundColor: '#f7f9fc',
                border: '1px solid #dfe7f1',
                borderRadius: '6px',
                color: '#1d2736',
              }}
            >
              <option value="">Atribuir depois</option>
              {technicians.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.role})
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.875rem', color: '#586779', marginBottom: '0.35rem' }}>
                Data Prevista *
              </label>
              <input
                type="date"
                required
                value={formData.scheduledDate}
                onChange={(e) => setFormData((prev) => ({ ...prev, scheduledDate: e.target.value }))}
                style={{
                  width: '100%',
                  padding: '0.625rem',
                  backgroundColor: '#f7f9fc',
                  border: '1px solid #dfe7f1',
                  borderRadius: '6px',
                  color: '#1d2736',
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.875rem', color: '#586779', marginBottom: '0.35rem' }}>
                Prioridade
              </label>
              <select
                value={formData.priority}
                onChange={(e) => setFormData((prev) => ({ ...prev, priority: e.target.value }))}
                style={{
                  width: '100%',
                  padding: '0.625rem',
                  backgroundColor: '#f7f9fc',
                  border: '1px solid #dfe7f1',
                  borderRadius: '6px',
                  color: '#1d2736',
                }}
              >
                <option value="LOW">Baixa</option>
                <option value="MEDIUM">Média</option>
                <option value="HIGH">Alta</option>
                <option value="CRITICAL">Crítica</option>
              </select>
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.875rem', color: '#586779', marginBottom: '0.35rem' }}>
              Observações / Instruções para o Técnico
            </label>
            <textarea
              rows={3}
              value={formData.notes}
              onChange={(e) => setFormData((prev) => ({ ...prev, notes: e.target.value }))}
              placeholder="Ex: Utilizar EPI classe 4 e checar nível de lubrificante..."
              style={{
                width: '100%',
                padding: '0.625rem',
                backgroundColor: '#f7f9fc',
                border: '1px solid #dfe7f1',
                borderRadius: '6px',
                color: '#1d2736',
              }}
            />
          </div>

          <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1rem' }}>
            <button
              type="button"
              onClick={() => setIsNewDrawerOpen(false)}
              style={{
                flex: 1,
                padding: '0.625rem',
                backgroundColor: '#dfe7f1',
                color: '#1d2736',
                border: 'none',
                borderRadius: '6px',
                cursor: 'pointer',
              }}
            >
              Cancelar
            </button>
            <button
              type="submit"
              style={{
                flex: 1,
                padding: '0.625rem',
                backgroundColor: '#0d3f85',
                color: '#fff',
                border: 'none',
                borderRadius: '6px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Confirmar Agendamento
            </button>
          </div>
        </form>
      </ModalDrawer>

      {/* Modal Drawer: Detalhes e Ciclo de Revisão */}
      <ModalDrawer
        isOpen={!!selectedInspection}
        onClose={() => setSelectedInspection(null)}
        title="Detalhes da Inspeção"
      >
        {selectedInspection && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div style={{ backgroundColor: '#f7f9fc', padding: '1rem', borderRadius: '8px', border: '1px solid #dfe7f1' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                <span style={{ fontSize: '0.875rem', color: '#627087' }}>ID: {selectedInspection.id}</span>
                <span style={{ fontSize: '0.875rem', fontWeight: 600, color: '#2d7df1' }}>
                  {INSPECTION_STATUS_LABELS[selectedInspection.status] || selectedInspection.status}
                </span>
              </div>
              <h3 style={{ margin: '0 0 0.5rem 0', color: '#1d2736', fontSize: '1.1rem' }}>
                {selectedInspection.templateTitle || selectedInspection.templateVersionTitle || 'Checklist Operacional'}
              </h3>
              <p style={{ margin: 0, color: '#586779', fontSize: '0.9rem' }}>
                {selectedInspection.clientName} • {selectedInspection.siteName}
              </p>
              {selectedInspection.equipmentName && (
                <p style={{ margin: '0.25rem 0 0 0', color: '#627087', fontSize: '0.85rem' }}>
                  Ativo: {selectedInspection.equipmentName}
                </p>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div style={{ backgroundColor: '#f7f9fc', padding: '0.75rem', borderRadius: '6px' }}>
                <span style={{ display: 'block', fontSize: '0.75rem', color: '#627087' }}>Progresso Itens</span>
                <strong style={{ color: '#1d2736', fontSize: '1.1rem' }}>
                  {selectedInspection.answeredCount || 0} / {selectedInspection.itemsCount || (selectedInspection.items?.length || 0)}
                </strong>
              </div>
              <div style={{ backgroundColor: '#f7f9fc', padding: '0.75rem', borderRadius: '6px' }}>
                <span style={{ display: 'block', fontSize: '0.75rem', color: '#627087' }}>Não Conformidades</span>
                <strong style={{ color: selectedInspection.nonConformityCount > 0 ? '#d94b4b' : '#1d9a63', fontSize: '1.1rem' }}>
                  {selectedInspection.nonConformityCount || 0}
                </strong>
              </div>
            </div>

            {(selectedInspection.status === 'SCHEDULED' || selectedInspection.status === 'ASSIGNED') && (
              <div style={{ marginTop: '1rem', borderTop: '1px solid #dfe7f1', paddingTop: '1rem' }}>
                <p style={{ fontSize: '0.875rem', color: '#586779' }}>
                  Esta inspeção está agendada e pronta para início em campo.
                </p>
                <button
                  type="button"
                  onClick={() => handleStartInspection(selectedInspection.id)}
                  style={{
                    width: '100%',
                    padding: '0.75rem',
                    backgroundColor: '#1d9a63',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '6px',
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.5rem',
                    cursor: 'pointer',
                  }}
                >
                  <Play size={18} />
                  Iniciar Execução
                </button>
              </div>
            )}

            {(selectedInspection.status === 'IN_PROGRESS' || selectedInspection.status === 'REJECTED') &&
              Array.isArray(selectedInspection.items) &&
              selectedInspection.items.length > 0 && (
                <div style={{ marginTop: '0.5rem', borderTop: '1px solid #dfe7f1', paddingTop: '1rem' }}>
                  <h4 style={{ margin: '0 0 0.75rem 0', color: '#2d7df1', fontSize: '0.95rem' }}>
                    Execução do Checklist Imutável
                  </h4>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', maxHeight: '300px', overflowY: 'auto', paddingRight: '0.25rem' }}>
                    {selectedInspection.items.map((item) => {
                      const currentAns = checklistAnswers[item.id] || { compliant: true, observation: '' };
                      return (
                        <div key={item.id} style={{ backgroundColor: '#f7f9fc', padding: '0.75rem', borderRadius: '6px', border: '1px solid #dfe7f1' }}>
                          <div style={{ fontSize: '0.85rem', color: '#1d2736', fontWeight: 500, marginBottom: '0.5rem' }}>
                            {item.itemTitle || item.title || item.prompt || item.text}
                          </div>
                          <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.5rem' }}>
                            <button
                              type="button"
                              onClick={() =>
                                setChecklistAnswers((prev) => ({
                                  ...prev,
                                  [item.id]: { ...currentAns, compliant: true },
                                }))
                              }
                              style={{
                                flex: 1,
                                padding: '0.35rem',
                                fontSize: '0.75rem',
                                fontWeight: 600,
                                borderRadius: '4px',
                                border: '1px solid',
                                borderColor: currentAns.compliant ? '#1d9a63' : '#dfe7f1',
                                backgroundColor: currentAns.compliant ? 'rgba(16, 185, 129, 0.2)' : 'transparent',
                                color: currentAns.compliant ? '#1d9a63' : '#627087',
                                cursor: 'pointer',
                              }}
                            >
                              ✓ Conforme
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setChecklistAnswers((prev) => ({
                                  ...prev,
                                  [item.id]: { ...currentAns, compliant: false },
                                }))
                              }
                              style={{
                                flex: 1,
                                padding: '0.35rem',
                                fontSize: '0.75rem',
                                fontWeight: 600,
                                borderRadius: '4px',
                                border: '1px solid',
                                borderColor: !currentAns.compliant ? '#d94b4b' : '#dfe7f1',
                                backgroundColor: !currentAns.compliant ? 'rgba(239, 68, 68, 0.2)' : 'transparent',
                                color: !currentAns.compliant ? '#d94b4b' : '#627087',
                                cursor: 'pointer',
                              }}
                            >
                              ✕ Não Conforme
                            </button>
                          </div>
                          <input
                            type="text"
                            placeholder="Observação técnica (opcional)..."
                            value={currentAns.observation}
                            onChange={(e) =>
                              setChecklistAnswers((prev) => ({
                                ...prev,
                                [item.id]: { ...currentAns, observation: e.target.value },
                              }))
                            }
                            style={{
                              width: '100%',
                              padding: '0.4rem 0.6rem',
                              backgroundColor: '#ffffff',
                              border: '1px solid #dfe7f1',
                              borderRadius: '4px',
                              color: '#1d2736',
                              fontSize: '0.8rem',
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    disabled={isReviewing}
                    onClick={() => handleSubmitInspection(selectedInspection.id)}
                    style={{
                      width: '100%',
                      marginTop: '0.75rem',
                      padding: '0.75rem',
                      backgroundColor: '#0d3f85',
                      color: '#fff',
                      border: 'none',
                      borderRadius: '6px',
                      fontWeight: 600,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.5rem',
                      cursor: 'pointer',
                    }}
                  >
                    <Send size={16} />
                    Finalizar e Enviar para Revisão
                  </button>
                </div>
              )}

            {/* Respostas, Evidências e Assinatura enviadas pelo Técnico (Mobile -> Supervisor Web) */}
            {(selectedInspection.status === 'SUBMITTED' ||
              selectedInspection.status === 'UNDER_REVIEW' ||
              selectedInspection.status === 'APPROVED' ||
              selectedInspection.status === 'REJECTED') && (
              <div style={{ marginTop: '0.5rem', borderTop: '1px solid #dfe7f1', paddingTop: '1rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div>
                  <h4 style={{ margin: '0 0 0.5rem 0', color: '#2d7df1', fontSize: '0.95rem' }}>
                    Respostas do Checklist (Enviadas pelo Técnico: {selectedInspection.technicianName || selectedInspection.responsible?.name || 'Técnico'})
                  </h4>
                  {selectedInspection.notes && (
                    <div style={{ backgroundColor: '#f7f9fc', padding: '0.75rem', borderRadius: '6px', border: '1px solid #dfe7f1', marginBottom: '0.75rem' }}>
                      <span style={{ display: 'block', fontSize: '0.75rem', color: '#627087', marginBottom: '0.25rem' }}>
                        Observação / Ocorrência registrada pelo Técnico:
                      </span>
                      <span style={{ color: '#1d2736', fontSize: '0.85rem' }}>{selectedInspection.notes}</span>
                    </div>
                  )}

                  {Array.isArray(selectedInspection.answers) && selectedInspection.answers.length > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', maxHeight: '320px', overflowY: 'auto', paddingRight: '0.25rem' }}>
                      {selectedInspection.answers.map((ans, idx) => {
                        const valStr = String(ans.value || '').trim();
                        const isNonConform = ['não', 'nao', 'ruim', 'non_conforming', 'non_conform'].includes(valStr.toLowerCase());
                        return (
                          <div
                            key={ans.id || idx}
                            style={{
                              backgroundColor: '#f7f9fc',
                              padding: '0.75rem',
                              borderRadius: '6px',
                              border: `1px solid ${isNonConform ? 'rgba(239, 68, 68, 0.45)' : '#dfe7f1'}`,
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                              <span style={{ fontSize: '0.85rem', color: '#1d2736', fontWeight: 500 }}>
                                {idx + 1}. {ans.question?.title || `Item ${idx + 1}`}
                              </span>
                              <span
                                style={{
                                  padding: '0.15rem 0.5rem',
                                  borderRadius: '9999px',
                                  fontSize: '0.75rem',
                                  fontWeight: 600,
                                  whiteSpace: 'nowrap',
                                  backgroundColor: isNonConform ? 'rgba(239, 68, 68, 0.15)' : 'rgba(16, 185, 129, 0.15)',
                                  color: isNonConform ? '#d94b4b' : '#1d9a63',
                                }}
                              >
                                {valStr || 'Respondido'}
                              </span>
                            </div>
                            {ans.observation && (
                              <div style={{ marginTop: '0.4rem', fontSize: '0.8rem', color: '#586779' }}>
                                <strong>Obs:</strong> {ans.observation}
                              </div>
                            )}
                            {ans.photoUrl && (
                              <div style={{ marginTop: '0.5rem' }}>
                                <span style={{ display: 'block', fontSize: '0.75rem', color: '#2d7df1', marginBottom: '0.25rem' }}>
                                  Evidência Fotográfica Anexada:
                                </span>
                                <img
                                  src={ans.photoUrl}
                                  alt="Evidência do item"
                                  style={{ maxWidth: '100%', maxHeight: '160px', borderRadius: '6px', border: '1px solid #dfe7f1', objectFit: 'cover' }}
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p style={{ fontSize: '0.85rem', color: '#627087', margin: 0 }}>
                      Nenhuma resposta detalhada registrada neste envio.
                    </p>
                  )}
                </div>

                {/* Assinatura Digital do Técnico */}
                {Array.isArray(selectedInspection.answers) &&
                  selectedInspection.answers.some((a) => a.signatureUrl) && (
                    <div style={{ backgroundColor: '#f7f9fc', padding: '0.75rem', borderRadius: '6px', border: '1px solid #dfe7f1' }}>
                      <span style={{ display: 'block', fontSize: '0.75rem', color: '#627087', marginBottom: '0.4rem' }}>
                        Assinatura Digital do Técnico em Campo:
                      </span>
                      <div style={{ backgroundColor: '#1d2736', padding: '0.5rem', borderRadius: '6px', textAlign: 'center' }}>
                        <img
                          src={selectedInspection.answers.find((a) => a.signatureUrl)?.signatureUrl}
                          alt="Assinatura do Técnico"
                          style={{ maxHeight: '90px', maxWidth: '100%', objectFit: 'contain' }}
                        />
                      </div>
                    </div>
                  )}

                {/* Histórico do Parecer do Supervisor se já avaliada */}
                {(selectedInspection.status === 'APPROVED' || selectedInspection.status === 'REJECTED') && (
                  <div
                    style={{
                      backgroundColor: selectedInspection.status === 'APPROVED' ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                      padding: '0.85rem',
                      borderRadius: '6px',
                      border: `1px solid ${selectedInspection.status === 'APPROVED' ? 'rgba(16, 185, 129, 0.35)' : 'rgba(239, 68, 68, 0.35)'}`,
                    }}
                  >
                    <strong style={{ display: 'block', fontSize: '0.85rem', color: selectedInspection.status === 'APPROVED' ? '#1d9a63' : '#d94b4b', marginBottom: '0.35rem' }}>
                      Avaliação do Supervisor: {selectedInspection.status === 'APPROVED' ? 'APROVADA' : 'REPROVADA'}
                    </strong>
                    {selectedInspection.reviewer?.name && (
                      <div style={{ fontSize: '0.8rem', color: '#586779' }}>
                        Responsável pela avaliação: <strong>{selectedInspection.reviewer.name}</strong>
                      </div>
                    )}
                    {selectedInspection.reviewedAt && (
                      <div style={{ fontSize: '0.8rem', color: '#627087' }}>
                        Data da avaliação: {new Date(selectedInspection.reviewedAt).toLocaleString('pt-BR')}
                      </div>
                    )}
                    <div style={{ fontSize: '0.85rem', color: '#1d2736', marginTop: '0.35rem' }}>
                      <strong>Parecer:</strong> {selectedInspection.reviewObservation || 'Sem observações adicionais.'}
                    </div>
                  </div>
                )}
              </div>
            )}

            {(selectedInspection.status === 'SUBMITTED' || selectedInspection.status === 'UNDER_REVIEW') && (
              <div style={{ marginTop: '1rem', borderTop: '1px solid #dfe7f1', paddingTop: '1rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                  <h4 style={{ margin: 0, color: '#d79b14' }}>Avaliação de Auditoria (Exclusivo Supervisor)</h4>
                  {selectedInspection.status === 'SUBMITTED' && (
                    <button
                      type="button"
                      disabled={isReviewing}
                      onClick={() => handleBeginReview(selectedInspection.id)}
                      className="toolbar-button"
                      style={{ padding: '0.25rem 0.65rem', fontSize: '0.75rem' }}
                    >
                      Iniciar Revisão
                    </button>
                  )}
                </div>
                <p style={{ fontSize: '0.85rem', color: '#627087', marginBottom: '0.75rem' }}>
                  A inspeção foi finalizada pelo técnico em campo e aguarda a avaliação do supervisor. Ao aprovar, o equipamento fica Ativo; ao reprovar, entra em Manutenção e exige justificativa.
                </p>

                <textarea
                  rows={3}
                  value={reviewReason}
                  onChange={(e) => setReviewReason(e.target.value)}
                  placeholder="Parecer do supervisor ou motivo de reprovação..."
                  style={{
                    width: '100%',
                    padding: '0.625rem',
                    backgroundColor: '#f7f9fc',
                    border: '1px solid #dfe7f1',
                    borderRadius: '6px',
                    color: '#1d2736',
                    marginBottom: '0.75rem',
                  }}
                />

                <div style={{ display: 'flex', gap: '0.75rem' }}>
                  <button
                    type="button"
                    disabled={isReviewing}
                    onClick={() => handleReject(selectedInspection.id)}
                    style={{
                      flex: 1,
                      padding: '0.625rem',
                      backgroundColor: '#d94b4b',
                      color: '#fff',
                      border: 'none',
                      borderRadius: '6px',
                      fontWeight: 600,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.5rem',
                      cursor: 'pointer',
                    }}
                  >
                    <XCircle size={18} />
                    Reprovar Inspeção
                  </button>
                  <button
                    type="button"
                    disabled={isReviewing}
                    onClick={() => handleApprove(selectedInspection.id)}
                    style={{
                      flex: 1,
                      padding: '0.625rem',
                      backgroundColor: '#1d9a63',
                      color: '#fff',
                      border: 'none',
                      borderRadius: '6px',
                      fontWeight: 600,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.5rem',
                      cursor: 'pointer',
                    }}
                  >
                    <CheckCircle2 size={18} />
                    Aprovar Inspeção
                  </button>
                </div>
              </div>
            )}

            {/* Cancelamento motivado para inspeções ainda não aprovadas nem canceladas (RN-029 / RN-030) */}
            {selectedInspection.status !== 'APPROVED' &&
              selectedInspection.status !== 'CANCELED' &&
              selectedInspection.status !== 'CANCELLED' && (
                <div style={{ borderTop: '1px solid #dfe7f1', paddingTop: '0.9rem' }}>
                  {!showCancelBox ? (
                    <button
                      type="button"
                      onClick={() => setShowCancelBox(true)}
                      className="toolbar-button"
                      style={{ width: '100%', justifyContent: 'center', color: '#d94b4b', borderColor: 'rgba(217, 75, 75, 0.35)' }}
                    >
                      Cancelar Inspeção (Requer Motivo)
                    </button>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', backgroundColor: '#fff5f5', padding: '0.75rem', borderRadius: '6px', border: '1px solid rgba(217,75,75,0.3)' }}>
                      <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#d94b4b' }}>
                        Motivo do Cancelamento (Obrigatório — RN-029):
                      </label>
                      <input
                        type="text"
                        value={cancelReason}
                        onChange={(e) => setCancelReason(e.target.value)}
                        placeholder="Descreva a justificativa técnica..."
                        style={{ padding: '0.5rem', borderRadius: '5px', border: '1px solid #fca5a5', backgroundColor: '#fff', color: '#1d2736', fontSize: '0.85rem' }}
                      />
                      <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <button
                          type="button"
                          onClick={() => { setShowCancelBox(false); setCancelReason(''); }}
                          className="toolbar-button"
                          style={{ flex: 1, justifyContent: 'center' }}
                        >
                          Voltar
                        </button>
                        <button
                          type="button"
                          disabled={isReviewing}
                          onClick={() => handleCancelInspection(selectedInspection.id)}
                          style={{ flex: 1, padding: '0.5rem', backgroundColor: '#d94b4b', color: '#fff', border: 'none', borderRadius: '6px', fontWeight: 600, cursor: 'pointer' }}
                        >
                          Confirmar Cancelamento
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

            {/* Linha do Tempo e Trilha de Auditoria (Task #51 e RN-086) */}
            <div style={{ marginTop: '1.25rem', borderTop: '1px solid #dfe7f1', paddingTop: '1.25rem' }}>
              <InspectionTimeline
                key={selectedInspection.id}
                inspectionId={selectedInspection.id}
                inspectionData={selectedInspection}
              />
            </div>
          </div>
        )}
      </ModalDrawer>
    </>
  );
};

export default OperationsPage;
