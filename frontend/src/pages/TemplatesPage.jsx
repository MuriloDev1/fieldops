import { useState, useEffect } from 'react';
import { DataTable } from '../shared/components/DataTable';
import { ModalDrawer } from '../shared/components/ModalDrawer';
import { StatusBadge } from '../shared/components/StatusBadge';
import { templatesApi } from '../core/services/api';
import { Plus, ArrowUpRight, Trash2, Layers } from 'lucide-react';
import { useToast } from '../core/context/ToastContext';

const RESPONSE_TYPE_LABELS = {
  CONFORM_NON_CONFORM: 'Conforme / Não Conforme',
  CONFORMITY: 'Conforme / Não Conforme',
  BOOLEAN: 'Sim / Não (Booleano)',
  SINGLE_CHOICE: 'Seleção Única (Bom / Regular / Ruim)',
  NUMBER: 'Medição Numérica',
  TEXT_SHORT: 'Texto / Observação',
  PHOTO: 'Captura de Foto Obrigatória',
};

const createInitialSection = () => ({
  title: 'Inspeção Visual e Segurança',
  description: 'Verificações iniciais obrigatórias do ativo',
  orderIndex: 0,
  items: [
    {
      text: 'Equipamento limpo e desobstruído?',
      responseType: 'CONFORM_NON_CONFORM',
      required: true,
      observationRequiredOnFailure: true,
      evidenceRequiredOnFailure: false,
      optionsJson: '[]',
      orderIndex: 0,
    },
    {
      text: 'Presença de ruídos, vazamentos ou vibrações anormais?',
      responseType: 'CONFORM_NON_CONFORM',
      required: true,
      observationRequiredOnFailure: true,
      evidenceRequiredOnFailure: true,
      optionsJson: '[]',
      orderIndex: 1,
    },
  ],
});

export const TemplatesPage = () => {
  const toast = useToast();
  const [templates, setTemplates] = useState([]);
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [activeVersionDetails, setActiveVersionDetails] = useState(null);
  const [isNewDrawerOpen, setIsNewDrawerOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  // New Template Form State
  const [formData, setFormData] = useState({
    title: '',
    category: 'Mecânica / Hidráulica',
    description: '',
    sections: [createInitialSection()],
  });

  const loadTemplates = async () => {
    setLoading(true);
    try {
      const data = await templatesApi.getAll();
      setTemplates(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Erro ao carregar modelos de checklist do banco:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTemplates();
  }, []);

  const handleSelectTemplate = async (template) => {
    setSelectedTemplate(template);
    setActiveVersionDetails(null);
    try {
      const details = await templatesApi.getActiveVersion(template.id);
      if (details) setActiveVersionDetails(details);
    } catch (err) {
      console.warn('Erro ao carregar versão ativa:', err);
    }
  };

  const handleAddSection = () => {
    setFormData((prev) => ({
      ...prev,
      sections: [
        ...prev.sections,
        {
          title: `Seção Técnica ${prev.sections.length + 1}`,
          description: '',
          orderIndex: prev.sections.length,
          items: [
            {
              text: '',
              responseType: 'CONFORM_NON_CONFORM',
              required: true,
              observationRequiredOnFailure: true,
              evidenceRequiredOnFailure: false,
              optionsJson: '[]',
              orderIndex: 0,
            },
          ],
        },
      ],
    }));
  };

  const handleRemoveSection = (secIdx) => {
    setFormData((prev) => {
      if (prev.sections.length <= 1) return prev;
      return {
        ...prev,
        sections: prev.sections
          .filter((_, idx) => idx !== secIdx)
          .map((sec, idx) => ({ ...sec, orderIndex: idx })),
      };
    });
  };

  const handleSectionTitleChange = (secIdx, val) => {
    setFormData((prev) => ({
      ...prev,
      sections: prev.sections.map((sec, idx) => (idx === secIdx ? { ...sec, title: val } : sec)),
    }));
  };

  const handleAddItem = (secIdx) => {
    setFormData((prev) => ({
      ...prev,
      sections: prev.sections.map((sec, idx) => {
        if (idx !== secIdx) return sec;
        return {
          ...sec,
          items: [
            ...sec.items,
            {
              text: '',
              responseType: 'CONFORM_NON_CONFORM',
              required: true,
              observationRequiredOnFailure: true,
              evidenceRequiredOnFailure: false,
              optionsJson: '[]',
              orderIndex: sec.items.length,
            },
          ],
        };
      }),
    }));
  };

  const handleRemoveItem = (secIdx, itemIdx) => {
    setFormData((prev) => ({
      ...prev,
      sections: prev.sections.map((sec, idx) => {
        if (idx !== secIdx || sec.items.length <= 1) return sec;
        return {
          ...sec,
          items: sec.items
            .filter((_, i) => i !== itemIdx)
            .map((it, i) => ({ ...it, orderIndex: i })),
        };
      }),
    }));
  };

  const handleItemFieldChange = (secIdx, itemIdx, field, val) => {
    setFormData((prev) => ({
      ...prev,
      sections: prev.sections.map((sec, sIdx) => {
        if (sIdx !== secIdx) return sec;
        return {
          ...sec,
          items: sec.items.map((it, iIdx) => {
            if (iIdx !== itemIdx) return it;
            const updated = { ...it, [field]: val };
            if (field === 'responseType' && val === 'SINGLE_CHOICE' && (!it.optionsJson || it.optionsJson === '[]')) {
              updated.optionsJson = '["Bom","Regular","Ruim","N/A"]';
            }
            return updated;
          }),
        };
      }),
    }));
  };

  const handleCreateTemplate = async (e) => {
    e.preventDefault();
    const hasEmptyItems = formData.sections.some(
      (sec) => !sec.title.trim() || sec.items.length === 0 || sec.items.some((it) => !it.text.trim() || !it.responseType)
    );
    if (hasEmptyItems) {
      toast.error('Preencha o título de todas as seções e o texto/tipo de todos os itens antes de salvar (RN-015 / RN-016).');
      return;
    }

    try {
      const created = await templatesApi.create(formData);
      setTemplates((prev) => [created, ...prev]);
      setIsNewDrawerOpen(false);
      setFormData({
        title: '',
        category: 'Mecânica / Hidráulica',
        description: '',
        sections: [createInitialSection()],
      });
      toast.success('Modelo de checklist criado e versão v1.0 publicada com sucesso!');
    } catch (err) {
      toast.error('Erro ao criar modelo: ' + (err?.response?.data?.message || err.message || 'Verifique os dados'));
    }
  };

  const handlePublishNewVersion = async (templateId) => {
    if (!confirm('Deseja publicar uma nova versão imutável deste checklist? Todas as novas inspeções passarão a utilizar a nova versão.')) {
      return;
    }
    try {
      await templatesApi.publish(templateId, {
        title: selectedTemplate?.title,
        description: 'Revisão periódica de conformidade operacional',
      });
      toast.success('Nova versão imutável publicada com sucesso!');
      loadTemplates();
      setSelectedTemplate(null);
    } catch (err) {
      toast.error('Erro ao publicar versão: ' + (err?.response?.data?.message || err.message));
    }
  };

  const columns = [
    {
      header: 'Título do Modelo',
      key: 'title',
      render: (val, row) => (
        <div>
          <strong style={{ color: '#1d2736', display: 'block' }}>{val}</strong>
          <small style={{ color: '#627087' }}>{row.description}</small>
        </div>
      ),
    },
    {
      header: 'Itens',
      key: 'itemsCount',
      render: (val, row) => (
        <span style={{ color: '#586779', fontSize: '0.85rem', fontWeight: 500 }}>
          {row.sectionsCount || 1} seç. • {val || 0} itens
        </span>
      ),
    },
    {
      header: 'Versão Ativa',
      key: 'versionNumber',
      render: (val) => (
        <span
          style={{
            padding: '0.2rem 0.5rem',
            borderRadius: '4px',
            backgroundColor: 'rgba(56, 189, 248, 0.15)',
            color: '#2d7df1',
            fontWeight: 600,
            fontSize: '0.8rem',
          }}
        >
          v{val || 1}.0
        </span>
      ),
    },
    {
      header: 'Status',
      key: 'status',
      render: (val) => <StatusBadge status={val === 'ACTIVE' ? 'OK' : 'Desativado'} />,
    },
  ];

  return (
    <>
      <div className="page-title-wrap" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1>Modelos de Checklist & Versões</h1>
          <p>Catálogo central de checklists dinâmicos com controle de versões imutáveis.</p>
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
          Novo Modelo
        </button>
      </div>

      <DataTable
        loading={loading}
        title="Checklists Cadastrados"
        columns={columns}
        data={templates}
        totalCount={templates.length}
        currentPage={1}
        onRowAction={(row) => handleSelectTemplate(row)}
      />

      {/* Drawer: Visualizar Versão Imutável do Checklist */}
      <ModalDrawer
        isOpen={!!selectedTemplate}
        onClose={() => setSelectedTemplate(null)}
        title="Checklist & Versão Imutável"
      >
        {selectedTemplate && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div style={{ backgroundColor: '#f7f9fc', padding: '1rem', borderRadius: '8px', border: '1px solid #dfe7f1' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                <span style={{ fontSize: '0.85rem', color: '#2d7df1', fontWeight: 600 }}>
                  Versão Oficial: v{selectedTemplate.versionNumber || 1}.0
                </span>
                <span style={{ fontSize: '0.75rem', color: '#1d9a63', backgroundColor: 'rgba(16,185,129,0.15)', padding: '0.2rem 0.5rem', borderRadius: '4px' }}>
                  Imutável
                </span>
              </div>
              <h3 style={{ margin: '0 0 0.5rem 0', color: '#1d2736' }}>{selectedTemplate.title}</h3>
              <p style={{ margin: 0, color: '#627087', fontSize: '0.875rem' }}>{selectedTemplate.description}</p>
            </div>

            {/* Checklist items breakdown */}
            <div>
              <h4 style={{ margin: '0 0 0.75rem 0', color: '#586779', fontSize: '0.95rem' }}>
                Seções e Itens do Checklist
              </h4>

              {activeVersionDetails?.sections && activeVersionDetails.sections.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {activeVersionDetails.sections.map((section, sIdx) => (
                    <div key={section.id || sIdx} style={{ backgroundColor: '#f7f9fc', borderRadius: '6px', padding: '0.75rem', border: '1px solid #dfe7f1' }}>
                      <strong style={{ color: '#2d7df1', fontSize: '0.85rem', display: 'block', marginBottom: '0.5rem' }}>
                        {(section.orderIndex ?? sIdx) + 1}. {section.title}
                      </strong>
                      <ul style={{ margin: 0, paddingLeft: '1.2rem', color: '#586779', fontSize: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                        {section.items?.map((item, iIdx) => (
                          <li key={item.id || iIdx}>
                            <span style={{ color: '#1d2736', fontWeight: 500 }}>
                              {item.text || item.title || item.prompt}
                            </span>
                            {item.required && <span style={{ color: '#d94b4b', fontWeight: 700 }}> *</span>}
                            <div style={{ fontSize: '0.72rem', color: '#627087', marginTop: '0.15rem' }}>
                              Tipo: {RESPONSE_TYPE_LABELS[item.responseType] || item.responseType}
                              {item.observationRequiredOnFailure ? ' • Obs. obrigatória se NC' : ''}
                              {item.evidenceRequiredOnFailure ? ' • Foto obrigatória se NC' : ''}
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ backgroundColor: '#f7f9fc', padding: '0.75rem', borderRadius: '6px', color: '#627087', fontSize: '0.85rem' }}>
                  <p style={{ margin: 0 }}>Carregando itens da versão ativa no banco de dados...</p>
                </div>
              )}
            </div>

            <div style={{ borderTop: '1px solid #dfe7f1', paddingTop: '1rem' }}>
              <button
                type="button"
                onClick={() => handlePublishNewVersion(selectedTemplate.id)}
                style={{
                  width: '100%',
                  padding: '0.625rem',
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
                <ArrowUpRight size={18} />
                Publicar Nova Versão Imutável
              </button>
            </div>
          </div>
        )}
      </ModalDrawer>

      {/* Drawer: Criar Novo Modelo */}
      <ModalDrawer
        isOpen={isNewDrawerOpen}
        onClose={() => setIsNewDrawerOpen(false)}
        title="Construtor de Modelo de Checklist"
      >
        <form onSubmit={handleCreateTemplate} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.875rem', color: '#586779', marginBottom: '0.35rem' }}>
              Título do Modelo *
            </label>
            <input
              type="text"
              required
              value={formData.title}
              onChange={(e) => setFormData((prev) => ({ ...prev, title: e.target.value }))}
              placeholder="Ex: Checklist Trimestral de Compressores"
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
              Categoria Operacional
            </label>
            <input
              type="text"
              value={formData.category}
              onChange={(e) => setFormData((prev) => ({ ...prev, category: e.target.value }))}
              placeholder="Ex: Mecânica, Elétrica, Segurança NR-12"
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
              Descrição Operacional *
            </label>
            <textarea
              rows={2}
              required
              value={formData.description}
              onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Descreva o escopo e as normas aplicadas..."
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

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.25rem' }}>
            <label style={{ fontSize: '0.875rem', color: '#1d2736', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <Layers size={16} color="#2d7df1" />
              Seções do Checklist ({formData.sections.length})
            </label>
            <button
              type="button"
              onClick={handleAddSection}
              className="toolbar-button"
              style={{ padding: '0.25rem 0.65rem', fontSize: '0.75rem' }}
            >
              + Nova Seção
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            {formData.sections.map((section, secIdx) => (
              <div
                key={secIdx}
                style={{
                  backgroundColor: '#f7f9fc',
                  border: '1px solid #dfe7f1',
                  borderRadius: '8px',
                  padding: '0.85rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.65rem',
                }}
              >
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  <input
                    type="text"
                    required
                    value={section.title}
                    onChange={(e) => handleSectionTitleChange(secIdx, e.target.value)}
                    placeholder={`Título da Seção #${secIdx + 1}`}
                    style={{
                      flex: 1,
                      padding: '0.45rem 0.6rem',
                      backgroundColor: '#ffffff',
                      border: '1px solid #cbd5e1',
                      borderRadius: '6px',
                      color: '#0d3f85',
                      fontWeight: 600,
                      fontSize: '0.85rem',
                    }}
                  />
                  {formData.sections.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveSection(secIdx)}
                      title="Remover seção"
                      style={{ background: 'transparent', border: 'none', color: '#d94b4b', cursor: 'pointer', padding: '0.25rem' }}
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {section.items.map((item, itemIdx) => (
                    <div
                      key={itemIdx}
                      style={{
                        backgroundColor: '#ffffff',
                        border: '1px solid #e2e8f0',
                        borderRadius: '6px',
                        padding: '0.6rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.45rem',
                      }}
                    >
                      <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                        <input
                          type="text"
                          required
                          value={item.text}
                          onChange={(e) => handleItemFieldChange(secIdx, itemIdx, 'text', e.target.value)}
                          placeholder={`Pergunta #${itemIdx + 1}`}
                          style={{
                            flex: 1,
                            padding: '0.45rem 0.55rem',
                            backgroundColor: '#f7f9fc',
                            border: '1px solid #dfe7f1',
                            borderRadius: '5px',
                            color: '#1d2736',
                            fontSize: '0.83rem',
                          }}
                        />
                        {section.items.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(secIdx, itemIdx)}
                            title="Remover item"
                            style={{ background: 'transparent', border: 'none', color: '#d94b4b', cursor: 'pointer', padding: '0.2rem' }}
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>

                      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                        <select
                          value={item.responseType}
                          onChange={(e) => handleItemFieldChange(secIdx, itemIdx, 'responseType', e.target.value)}
                          style={{
                            flex: 1,
                            minWidth: '160px',
                            padding: '0.35rem 0.5rem',
                            backgroundColor: '#f7f9fc',
                            border: '1px solid #dfe7f1',
                            borderRadius: '5px',
                            color: '#1d2736',
                            fontSize: '0.78rem',
                          }}
                        >
                          <option value="CONFORM_NON_CONFORM">Conforme / Não Conforme</option>
                          <option value="BOOLEAN">Sim / Não (Booleano)</option>
                          <option value="SINGLE_CHOICE">Seleção Única</option>
                          <option value="NUMBER">Medição Numérica</option>
                          <option value="TEXT_SHORT">Texto / Observação</option>
                          <option value="PHOTO">Foto Obrigatória</option>
                        </select>

                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.75rem', color: '#586779', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={Boolean(item.required)}
                            onChange={(e) => handleItemFieldChange(secIdx, itemIdx, 'required', e.target.checked)}
                          />
                          Obrigatório
                        </label>

                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.75rem', color: '#586779', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={Boolean(item.evidenceRequiredOnFailure)}
                            onChange={(e) => handleItemFieldChange(secIdx, itemIdx, 'evidenceRequiredOnFailure', e.target.checked)}
                          />
                          Foto se NC
                        </label>
                      </div>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => handleAddItem(secIdx)}
                  className="toolbar-button"
                  style={{ alignSelf: 'flex-start', padding: '0.25rem 0.65rem', fontSize: '0.75rem' }}
                >
                  + Adicionar Item nesta Seção
                </button>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.75rem' }}>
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
              Salvar e Publicar Modelo
            </button>
          </div>
        </form>
      </ModalDrawer>
    </>
  );
};

export default TemplatesPage;
