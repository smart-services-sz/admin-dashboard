'use client';

import { FormEvent, KeyboardEvent, SyntheticEvent, useEffect, useMemo, useState } from 'react';
import {
  Braces,
  Building2,
  CheckCircle2,
  MapPin,
  Plus,
  RotateCcw,
  Save,
  Settings2,
  Tags,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-react';
import {
  MunicipalityCategory,
  MunicipalityConfiguration,
  municipalConfigService,
} from '@/services/municipal-config.service';
import styles from './municipal-config-panel.module.css';

type Priority = MunicipalityCategory['defaultPriority'];

// Catalogo cerrado del dominio: el gateway rechaza cualquier otro codigo.
const CATEGORY_CATALOG: ReadonlyArray<{
  code: string;
  name: string;
  hint: string;
  priority: Priority;
}> = [
  { code: 'agua_y_cloacas', name: 'Agua y cloacas', hint: 'Pérdidas, cloacas, zanjas y desagües', priority: 'media' },
  { code: 'alumbrado', name: 'Alumbrado', hint: 'Luminarias apagadas o dañadas', priority: 'baja' },
  { code: 'baches_y_pavimento', name: 'Baches y pavimento', hint: 'Baches, veredas y hundimientos', priority: 'media' },
  { code: 'arbolado', name: 'Arbolado', hint: 'Árboles caídos, ramas y poda', priority: 'media' },
  { code: 'residuos', name: 'Residuos', hint: 'Basura acumulada y contenedores', priority: 'media' },
  { code: 'electricidad', name: 'Electricidad', hint: 'Cables caídos y cortes de luz', priority: 'alta' },
  { code: 'gas', name: 'Gas', hint: 'Fugas y olor a gas', priority: 'alta' },
  { code: 'transporte', name: 'Transporte', hint: 'Semáforos, señales y paradas', priority: 'media' },
  { code: 'infraestructura', name: 'Infraestructura', hint: 'Plazas, mobiliario y edificios', priority: 'baja' },
  { code: 'otros', name: 'Otros', hint: 'Problemas que no encajan en otra categoría', priority: 'baja' },
];

const PRIORITY_LABELS: Record<Priority, string> = { alta: 'Alta', media: 'Media', baja: 'Baja' };

type Tab = 'general' | 'categories' | 'territory' | 'rules';

const TABS: ReadonlyArray<{ id: Tab; label: string; icon: typeof Settings2 }> = [
  { id: 'general', label: 'General', icon: Settings2 },
  { id: 'categories', label: 'Categorías', icon: Tags },
  { id: 'territory', label: 'Áreas y barrios', icon: MapPin },
  { id: 'rules', label: 'Reglas', icon: Braces },
];

const SLUG_PATTERN = /^[a-z0-9]+(?:_[a-z0-9]+)*$/;

function emptyMunicipality(): MunicipalityConfiguration {
  return {
    id: '',
    name: '',
    country: 'Argentina',
    province: '',
    defaultCity: '',
    timezone: 'America/Argentina/Buenos_Aires',
    allowedCountries: ['Argentina'],
    allowedAdminAreas: [],
    isActive: true,
    areas: [],
    categories: [],
    neighborhoods: [],
    rules: [],
  };
}

// La API devuelve columnas extra (createdAt, municipalityId, ...) que el gateway
// rechaza con forbidNonWhitelisted; se trabaja siempre con la forma del DTO.
function normalize(source: MunicipalityConfiguration): MunicipalityConfiguration {
  return {
    id: source.id,
    name: source.name ?? '',
    country: source.country ?? 'Argentina',
    province: source.province ?? '',
    defaultCity: source.defaultCity ?? '',
    timezone: source.timezone ?? 'America/Argentina/Buenos_Aires',
    allowedCountries: [...(source.allowedCountries ?? [])],
    allowedAdminAreas: [...(source.allowedAdminAreas ?? [])],
    isActive: source.isActive ?? true,
    areas: (source.areas ?? []).map((area) => ({
      slug: area.slug,
      name: area.name,
      description: area.description ?? '',
      isActive: area.isActive,
    })),
    categories: (source.categories ?? []).map((category) => ({
      code: category.code,
      name: category.name,
      description: category.description ?? '',
      defaultPriority: category.defaultPriority,
      isActive: category.isActive,
    })),
    neighborhoods: (source.neighborhoods ?? []).map((neighborhood) => ({
      slug: neighborhood.slug,
      name: neighborhood.name,
      areaSlug: neighborhood.areaSlug ?? '',
      isActive: neighborhood.isActive,
    })),
    rules: (source.rules ?? []).map((rule) => ({
      key: rule.key,
      value: rule.value,
      description: rule.description ?? '',
      isActive: rule.isActive,
    })),
  };
}

function optional(value?: string | null): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function toPayload(draft: MunicipalityConfiguration): MunicipalityConfiguration {
  return {
    id: draft.id.trim(),
    name: draft.name.trim(),
    country: draft.country.trim(),
    province: optional(draft.province),
    defaultCity: optional(draft.defaultCity),
    timezone: draft.timezone.trim(),
    allowedCountries: draft.allowedCountries,
    allowedAdminAreas: draft.allowedAdminAreas,
    isActive: draft.isActive,
    areas: draft.areas.map((area) => ({
      slug: area.slug,
      name: area.name.trim(),
      description: optional(area.description),
      isActive: area.isActive,
    })),
    categories: draft.categories.map((category) => ({
      code: category.code,
      name: category.name.trim(),
      description: optional(category.description),
      defaultPriority: category.defaultPriority,
      isActive: category.isActive,
    })),
    neighborhoods: draft.neighborhoods.map((neighborhood) => ({
      slug: neighborhood.slug,
      name: neighborhood.name.trim(),
      areaSlug: optional(neighborhood.areaSlug),
      isActive: neighborhood.isActive,
    })),
    rules: draft.rules.map((rule) => ({
      key: rule.key,
      value: rule.value,
      description: optional(rule.description),
      isActive: rule.isActive,
    })),
  };
}

function toSlug(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function parseJsonObject(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function ChipInput({
  label,
  values,
  placeholder,
  onChange,
}: {
  label: string;
  values: string[];
  placeholder: string;
  onChange: (values: string[]) => void;
}) {
  const [text, setText] = useState('');

  function commit() {
    const additions = text.split(',').map((part) => part.trim()).filter(Boolean);
    if (additions.length) {
      onChange([...new Set([...values, ...additions])]);
    }
    setText('');
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      commit();
    } else if (event.key === 'Backspace' && !text && values.length) {
      onChange(values.slice(0, -1));
    }
  }

  return (
    <div className={styles.field}>
      <span className={styles.fieldLabel}>{label}</span>
      <div className={styles.chipBox}>
        {values.map((value) => (
          <span key={value} className={styles.chip}>
            {value}
            <button type="button" aria-label={`Quitar ${value}`} onClick={() => onChange(values.filter((item) => item !== value))}>
              <X size={12} aria-hidden />
            </button>
          </span>
        ))}
        <input
          aria-label={label}
          value={text}
          placeholder={values.length ? '' : placeholder}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
          onBlur={commit}
        />
      </div>
    </div>
  );
}

export function MunicipalConfigPanel() {
  const [municipalities, setMunicipalities] = useState<MunicipalityConfiguration[]>([]);
  const [saved, setSaved] = useState<MunicipalityConfiguration | null>(null);
  const [draft, setDraft] = useState<MunicipalityConfiguration>(emptyMunicipality);
  const [tab, setTab] = useState<Tab>('general');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [newArea, setNewArea] = useState({ name: '', description: '' });
  const [newNeighborhood, setNewNeighborhood] = useState({ name: '', areaSlug: '' });
  const [newRule, setNewRule] = useState({ key: '', value: '{}' });
  const [ruleTexts, setRuleTexts] = useState<Record<string, string>>({});

  const isNew = saved === null;
  const baseline = useMemo(() => saved ?? emptyMunicipality(), [saved]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline);
  const persisted = useMemo(
    () => ({
      areas: new Set(saved?.areas.map((item) => item.slug)),
      categories: new Set(saved?.categories.map((item) => item.code)),
      neighborhoods: new Set(saved?.neighborhoods.map((item) => item.slug)),
      rules: new Set(saved?.rules.map((item) => item.key)),
    }),
    [saved],
  );
  const invalidRules = Object.entries(ruleTexts)
    .filter(([, text]) => parseJsonObject(text) === null)
    .map(([key]) => key);
  const activeCategories = draft.categories.filter((item) => item.isActive).length;
  const idValid = SLUG_PATTERN.test(draft.id);
  const canSave = dirty && !saving && idValid && Boolean(draft.name.trim()) && Boolean(draft.country.trim()) && invalidRules.length === 0;

  function select(source: MunicipalityConfiguration | null) {
    const next = source ? normalize(source) : null;
    setSaved(next);
    setDraft(next ? structuredClone(next) : emptyMunicipality());
    setRuleTexts({});
  }

  async function loadMunicipalities(selectId?: string) {
    setLoading(true);
    setError('');
    try {
      const result = await municipalConfigService.list(true);
      setMunicipalities(result);
      select(result.find((item) => item.id === selectId) ?? result[0] ?? null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudieron cargar los municipios.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadMunicipalities();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function confirmDiscard(): boolean {
    return !dirty || window.confirm('Hay cambios sin guardar. ¿Querés descartarlos?');
  }

  function switchTo(source: MunicipalityConfiguration | null) {
    if (!confirmDiscard()) return;
    select(source);
    setTab('general');
    setNotice('');
    setError('');
  }

  function update<K extends keyof MunicipalityConfiguration>(key: K, value: MunicipalityConfiguration[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function patchItem<K extends 'areas' | 'categories' | 'neighborhoods' | 'rules'>(
    key: K,
    index: number,
    patch: Partial<MunicipalityConfiguration[K][number]>,
  ) {
    setDraft((current) => ({
      ...current,
      [key]: (current[key] as MunicipalityConfiguration[K][number][]).map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item,
      ),
    }));
  }

  function removeItem(key: 'areas' | 'categories' | 'neighborhoods' | 'rules', index: number) {
    setDraft((current) => ({
      ...current,
      [key]: (current[key] as unknown[]).filter((_, itemIndex) => itemIndex !== index),
    }));
  }

  function enableCategory(code: string) {
    const existingIndex = draft.categories.findIndex((item) => item.code === code);
    if (existingIndex >= 0) {
      patchItem('categories', existingIndex, { isActive: true });
      return;
    }
    const entry = CATEGORY_CATALOG.find((item) => item.code === code);
    if (!entry) return;
    update('categories', [
      ...draft.categories,
      { code: entry.code, name: entry.name, description: '', defaultPriority: entry.priority, isActive: true },
    ]);
  }

  function enableAllCategories() {
    const byCode = new Map(draft.categories.map((item) => [item.code, item]));
    update(
      'categories',
      CATEGORY_CATALOG.map((entry) => {
        const existing = byCode.get(entry.code);
        return existing
          ? { ...existing, isActive: true }
          : { code: entry.code, name: entry.name, description: '', defaultPriority: entry.priority, isActive: true };
      }),
    );
  }

  function addArea(event: SyntheticEvent) {
    event.preventDefault();
    const name = newArea.name.trim();
    const slug = toSlug(name);
    if (!slug) return;
    if (draft.areas.some((area) => area.slug === slug)) {
      setError(`Ya existe un área con el identificador "${slug}".`);
      return;
    }
    update('areas', [...draft.areas, { slug, name, description: newArea.description.trim(), isActive: true }]);
    setNewArea({ name: '', description: '' });
    setError('');
  }

  function addNeighborhood(event: SyntheticEvent) {
    event.preventDefault();
    const name = newNeighborhood.name.trim();
    const slug = toSlug(name);
    if (!slug) return;
    if (draft.neighborhoods.some((item) => item.slug === slug)) {
      setError(`Ya existe un barrio con el identificador "${slug}".`);
      return;
    }
    update('neighborhoods', [...draft.neighborhoods, { slug, name, areaSlug: newNeighborhood.areaSlug, isActive: true }]);
    setNewNeighborhood({ name: '', areaSlug: newNeighborhood.areaSlug });
    setError('');
  }

  function addRule(event: SyntheticEvent) {
    event.preventDefault();
    const key = toSlug(newRule.key);
    const value = parseJsonObject(newRule.value);
    if (!key) return;
    if (draft.rules.some((rule) => rule.key === key)) {
      setError(`Ya existe una regla con la clave "${key}".`);
      return;
    }
    if (!value) {
      setError('El valor de la regla debe ser un objeto JSON válido, por ejemplo {"max": 10}.');
      return;
    }
    update('rules', [...draft.rules, { key, value, description: '', isActive: true }]);
    setNewRule({ key: '', value: '{}' });
    setError('');
  }

  function editRuleValue(index: number, key: string, text: string) {
    setRuleTexts((current) => ({ ...current, [key]: text }));
    const value = parseJsonObject(text);
    if (value) {
      patchItem('rules', index, { value });
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const result = await municipalConfigService.save(toPayload(draft));
      await loadMunicipalities(result?.id ?? draft.id);
      setNotice('Configuración municipal guardada.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo guardar la configuración.');
    } finally {
      setSaving(false);
    }
  }

  function discard() {
    if (!confirmDiscard()) return;
    setDraft(structuredClone(baseline));
    setRuleTexts({});
    setError('');
  }

  return (
    <section className={styles.root} aria-busy={loading || saving}>
      <aside className={styles.sidebar}>
        <header className={styles.sidebarHeader}>
          <h2>Municipios</h2>
          <button type="button" className={styles.ghostButton} onClick={() => switchTo(null)}>
            <Plus size={16} aria-hidden /> Nuevo municipio
          </button>
        </header>
        {loading && municipalities.length === 0 ? (
          <p role="status" className={styles.muted}>Cargando municipios...</p>
        ) : municipalities.length > 0 ? (
          <ul className={styles.municipalityList}>
            {municipalities.map((municipality) => {
              const active = municipality.categories?.filter((item) => item.isActive).length ?? 0;
              return (
                <li key={municipality.id}>
                  <button
                    type="button"
                    className={styles.municipalityCard}
                    aria-pressed={!isNew && saved?.id === municipality.id}
                    onClick={() => switchTo(municipality)}
                  >
                    <span className={styles.municipalityIcon}><Building2 size={18} aria-hidden /></span>
                    <span className={styles.municipalityText}>
                      <strong>{municipality.name}</strong>
                      <code>{municipality.id}</code>
                      <small>
                        {active} categorías activas · {municipality.areas?.length ?? 0} áreas
                      </small>
                    </span>
                    <span className={styles.badge} data-tone={municipality.isActive ? 'ok' : 'off'}>
                      {municipality.isActive ? 'Activo' : 'Inactivo'}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className={styles.muted}>No hay municipios configurados.</p>
        )}
      </aside>

      <form className={styles.editor} onSubmit={(event) => void save(event)} noValidate>
        <header className={styles.editorHeader}>
          <div>
            <p className={styles.eyebrow}>{isNew ? 'Alta de municipio' : 'Configuración municipal'}</p>
            <h2>{isNew ? 'Nuevo municipio' : draft.name || saved?.name}</h2>
          </div>
          {!isNew && (
            <span className={styles.badge} data-tone={draft.isActive ? 'ok' : 'off'}>
              {draft.isActive ? 'Activo' : 'Inactivo'}
            </span>
          )}
        </header>

        {error && <p role="alert" className={styles.alert}><TriangleAlert size={16} aria-hidden /> {error}</p>}
        {notice && !dirty && <p role="status" className={styles.success}><CheckCircle2 size={16} aria-hidden /> {notice}</p>}
        {activeCategories === 0 && (
          <p className={styles.warning}>
            <TriangleAlert size={16} aria-hidden />
            Sin categorías activas: el bot de WhatsApp y el sitio público no podrán crear reclamos para este municipio.
          </p>
        )}

        <div role="tablist" aria-label="Secciones de configuración" className={styles.tabs}>
          {TABS.map(({ id, label, icon: Icon }) => {
            const count =
              id === 'categories' ? `${activeCategories}/${CATEGORY_CATALOG.length}`
                : id === 'territory' ? String(draft.areas.length + draft.neighborhoods.length)
                  : id === 'rules' ? String(draft.rules.length) : null;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                id={`municipal-tab-${id}`}
                aria-selected={tab === id}
                aria-controls={`municipal-panel-${id}`}
                className={styles.tab}
                onClick={() => setTab(id)}
              >
                <Icon size={16} aria-hidden />
                {label}
                {count !== null && <span className={styles.tabCount}>{count}</span>}
              </button>
            );
          })}
        </div>

        <div role="tabpanel" id={`municipal-panel-${tab}`} aria-labelledby={`municipal-tab-${tab}`} className={styles.tabPanel}>
          {tab === 'general' && (
            <div className={styles.sections}>
              <fieldset className={styles.section}>
                <legend>Identidad</legend>
                <div className={styles.grid2}>
                  <div className={styles.field}>
                    <label htmlFor="municipality-id" className={styles.fieldLabel}>Identificador municipal (slug)</label>
                    <input
                      id="municipality-id"
                      required
                      value={draft.id}
                      disabled={!isNew}
                      aria-invalid={Boolean(draft.id) && !idValid}
                      aria-describedby="municipality-id-help"
                      placeholder="funes"
                      onChange={(event) => update('id', toSlug(event.target.value))}
                    />
                    <small id="municipality-id-help" className={styles.help}>
                      {isNew ? 'Se usa en AI_MUNICIPALITY_ID y PUBLIC_MUNICIPALITY_ID. No se puede cambiar después.' : 'No editable.'}
                    </small>
                  </div>
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>Nombre</span>
                    <input required maxLength={160} value={draft.name} placeholder="Municipalidad de Funes" onChange={(event) => update('name', event.target.value)} />
                  </label>
                </div>
                <label className={styles.switchRow}>
                  <input type="checkbox" role="switch" checked={draft.isActive} onChange={(event) => update('isActive', event.target.checked)} />
                  <span>
                    <strong>Municipio activo</strong>
                    <small>Si está inactivo, no se aceptan reclamos nuevos para este municipio.</small>
                  </span>
                </label>
              </fieldset>

              <fieldset className={styles.section}>
                <legend>Ubicación y cobertura</legend>
                <div className={styles.grid2}>
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>País</span>
                    <input required maxLength={120} value={draft.country} onChange={(event) => update('country', event.target.value)} />
                  </label>
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>Provincia</span>
                    <input maxLength={120} value={draft.province ?? ''} placeholder="Santa Fe" onChange={(event) => update('province', event.target.value)} />
                  </label>
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>Ciudad para geocodificación</span>
                    <input maxLength={160} value={draft.defaultCity ?? ''} placeholder="Funes" onChange={(event) => update('defaultCity', event.target.value)} />
                    <small className={styles.help}>Debe coincidir con la localidad que devuelve el geocodificador.</small>
                  </label>
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>Zona horaria</span>
                    <input required maxLength={80} value={draft.timezone} onChange={(event) => update('timezone', event.target.value)} />
                  </label>
                </div>
                <ChipInput label="Países permitidos" placeholder="Escribí y presioná Enter" values={draft.allowedCountries} onChange={(values) => update('allowedCountries', values)} />
                <ChipInput label="Áreas geográficas permitidas" placeholder="Ej: Funes, Santa Fe" values={draft.allowedAdminAreas} onChange={(values) => update('allowedAdminAreas', values)} />
              </fieldset>
            </div>
          )}

          {tab === 'categories' && (
            <div className={styles.sections}>
              <div className={styles.sectionIntro}>
                <p>
                  Habilitá los tipos de reclamo que atiende el municipio. Solo las categorías <strong>activas</strong> se
                  pueden usar en el alta por WhatsApp y en el sitio público.
                </p>
                <button type="button" className={styles.ghostButton} onClick={enableAllCategories} disabled={activeCategories === CATEGORY_CATALOG.length}>
                  <CheckCircle2 size={16} aria-hidden /> Habilitar todas
                </button>
              </div>
              <ul className={styles.categoryGrid}>
                {CATEGORY_CATALOG.map((entry) => {
                  const index = draft.categories.findIndex((item) => item.code === entry.code);
                  const category = index >= 0 ? draft.categories[index] : null;
                  const enabled = Boolean(category?.isActive);
                  return (
                    <li key={entry.code} className={styles.categoryCard} data-enabled={enabled}>
                      <label className={styles.switchRow}>
                        <input
                          type="checkbox"
                          role="switch"
                          aria-label={`Habilitar ${entry.name}`}
                          checked={enabled}
                          onChange={(event) =>
                            event.target.checked ? enableCategory(entry.code) : patchItem('categories', index, { isActive: false })
                          }
                        />
                        <span>
                          <strong>{category?.name || entry.name}</strong>
                          <small>{entry.hint}</small>
                        </span>
                      </label>
                      <code className={styles.code}>{entry.code}</code>
                      {category && (
                        <div className={styles.categoryFields}>
                          <label className={styles.field}>
                            <span className={styles.fieldLabel}>Nombre visible</span>
                            <input aria-label={`Nombre de categoría ${entry.code}`} maxLength={120} value={category.name} onChange={(event) => patchItem('categories', index, { name: event.target.value })} />
                          </label>
                          <label className={styles.field}>
                            <span className={styles.fieldLabel}>Prioridad por defecto</span>
                            <select aria-label={`Prioridad de ${entry.code}`} value={category.defaultPriority} onChange={(event) => patchItem('categories', index, { defaultPriority: event.target.value as Priority })}>
                              {(Object.keys(PRIORITY_LABELS) as Priority[]).map((priority) => (
                                <option key={priority} value={priority}>{PRIORITY_LABELS[priority]}</option>
                              ))}
                            </select>
                          </label>
                          {!persisted.categories.has(entry.code) && <span className={styles.pending}>Sin guardar</span>}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {tab === 'territory' && (
            <div className={styles.sections}>
              <fieldset className={styles.section}>
                <legend>Áreas operativas</legend>
                <p className={styles.help}>Dependencias o equipos del municipio. Se usan para asignar barrios y el alcance de los operadores.</p>
                {draft.areas.length === 0 ? (
                  <p className={styles.empty}>Todavía no hay áreas.</p>
                ) : (
                  <ul className={styles.itemList}>
                    {draft.areas.map((area, index) => (
                      <li key={area.slug} className={styles.itemRow} data-inactive={!area.isActive}>
                        <div className={styles.itemMain}>
                          <input aria-label={`Nombre de área ${area.slug}`} maxLength={120} value={area.name} onChange={(event) => patchItem('areas', index, { name: event.target.value })} />
                          <input aria-label={`Descripción de área ${area.slug}`} maxLength={500} value={area.description ?? ''} placeholder="Descripción (opcional)" onChange={(event) => patchItem('areas', index, { description: event.target.value })} />
                          <code className={styles.code}>{area.slug}</code>
                        </div>
                        <ItemControls
                          label={area.name}
                          active={area.isActive}
                          persisted={persisted.areas.has(area.slug)}
                          onToggle={(isActive) => patchItem('areas', index, { isActive })}
                          onRemove={() => removeItem('areas', index)}
                        />
                      </li>
                    ))}
                  </ul>
                )}
                <div className={styles.addRow} role="group" aria-label="Agregar área">
                  <input aria-label="Nueva área" maxLength={120} value={newArea.name} placeholder="Nombre del área" onChange={(event) => setNewArea({ ...newArea, name: event.target.value })} onKeyDown={(event) => { if (event.key === 'Enter') addArea(event); }} />
                  <input aria-label="Descripción de la nueva área" maxLength={500} value={newArea.description} placeholder="Descripción (opcional)" onChange={(event) => setNewArea({ ...newArea, description: event.target.value })} onKeyDown={(event) => { if (event.key === 'Enter') addArea(event); }} />
                  <button type="button" className={styles.ghostButton} disabled={!toSlug(newArea.name)} onClick={addArea}>
                    <Plus size={16} aria-hidden /> Agregar área
                  </button>
                </div>
              </fieldset>

              <fieldset className={styles.section}>
                <legend>Barrios</legend>
                {draft.neighborhoods.length === 0 ? (
                  <p className={styles.empty}>Todavía no hay barrios.</p>
                ) : (
                  <ul className={styles.itemList}>
                    {draft.neighborhoods.map((neighborhood, index) => (
                      <li key={neighborhood.slug} className={styles.itemRow} data-inactive={!neighborhood.isActive}>
                        <div className={styles.itemMain}>
                          <input aria-label={`Nombre de barrio ${neighborhood.slug}`} maxLength={120} value={neighborhood.name} onChange={(event) => patchItem('neighborhoods', index, { name: event.target.value })} />
                          <select aria-label={`Área de ${neighborhood.slug}`} value={neighborhood.areaSlug ?? ''} onChange={(event) => patchItem('neighborhoods', index, { areaSlug: event.target.value })}>
                            <option value="">Sin área</option>
                            {draft.areas.map((area) => <option key={area.slug} value={area.slug}>{area.name}</option>)}
                          </select>
                          <code className={styles.code}>{neighborhood.slug}</code>
                        </div>
                        <ItemControls
                          label={neighborhood.name}
                          active={neighborhood.isActive}
                          persisted={persisted.neighborhoods.has(neighborhood.slug)}
                          onToggle={(isActive) => patchItem('neighborhoods', index, { isActive })}
                          onRemove={() => removeItem('neighborhoods', index)}
                        />
                      </li>
                    ))}
                  </ul>
                )}
                <div className={styles.addRow} role="group" aria-label="Agregar barrio">
                  <input aria-label="Nuevo barrio" maxLength={120} value={newNeighborhood.name} placeholder="Nombre del barrio" onChange={(event) => setNewNeighborhood({ ...newNeighborhood, name: event.target.value })} onKeyDown={(event) => { if (event.key === 'Enter') addNeighborhood(event); }} />
                  <select aria-label="Área del nuevo barrio" value={newNeighborhood.areaSlug} onChange={(event) => setNewNeighborhood({ ...newNeighborhood, areaSlug: event.target.value })}>
                    <option value="">Sin área</option>
                    {draft.areas.map((area) => <option key={area.slug} value={area.slug}>{area.name}</option>)}
                  </select>
                  <button type="button" className={styles.ghostButton} disabled={!toSlug(newNeighborhood.name)} onClick={addNeighborhood}>
                    <Plus size={16} aria-hidden /> Agregar barrio
                  </button>
                </div>
              </fieldset>
            </div>
          )}

          {tab === 'rules' && (
            <fieldset className={styles.section}>
              <legend>Reglas municipales</legend>
              <p className={styles.help}>Parámetros en formato JSON para los demás servicios. El valor debe ser un objeto.</p>
              {draft.rules.length === 0 ? (
                <p className={styles.empty}>Todavía no hay reglas.</p>
              ) : (
                <ul className={styles.itemList}>
                  {draft.rules.map((rule, index) => {
                    const text = ruleTexts[rule.key] ?? JSON.stringify(rule.value, null, 2);
                    const invalid = invalidRules.includes(rule.key);
                    return (
                      <li key={rule.key} className={styles.itemRow} data-inactive={!rule.isActive}>
                        <div className={styles.itemMain}>
                          <code className={styles.code}>{rule.key}</code>
                          <textarea
                            aria-label={`Valor JSON de ${rule.key}`}
                            aria-invalid={invalid}
                            rows={Math.min(10, text.split('\n').length + 1)}
                            value={text}
                            onChange={(event) => editRuleValue(index, rule.key, event.target.value)}
                          />
                          {invalid && <small className={styles.fieldError}>JSON inválido: corregilo para poder guardar.</small>}
                        </div>
                        <ItemControls
                          label={rule.key}
                          active={rule.isActive}
                          persisted={persisted.rules.has(rule.key)}
                          onToggle={(isActive) => patchItem('rules', index, { isActive })}
                          onRemove={() => {
                            removeItem('rules', index);
                            setRuleTexts((current) => {
                              const next = { ...current };
                              delete next[rule.key];
                              return next;
                            });
                          }}
                        />
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className={styles.addRow} role="group" aria-label="Agregar regla">
                <input aria-label="Clave de regla" value={newRule.key} placeholder="clave_de_regla" onChange={(event) => setNewRule({ ...newRule, key: toSlug(event.target.value) })} />
                <input aria-label="Valor JSON de nueva regla" value={newRule.value} onChange={(event) => setNewRule({ ...newRule, value: event.target.value })} />
                <button type="button" className={styles.ghostButton} disabled={!newRule.key} onClick={addRule}>
                  <Plus size={16} aria-hidden /> Agregar regla
                </button>
              </div>
            </fieldset>
          )}
        </div>

        <footer className={styles.saveBar} data-dirty={dirty}>
          <span className={styles.saveStatus}>
            {dirty ? 'Cambios sin guardar' : isNew ? 'Completá los datos del municipio' : 'Sin cambios pendientes'}
          </span>
          <div className={styles.saveActions}>
            <button type="button" className={styles.ghostButton} onClick={discard} disabled={!dirty || saving}>
              <RotateCcw size={16} aria-hidden /> Descartar
            </button>
            <button type="submit" className={styles.primaryButton} disabled={!canSave}>
              <Save size={16} aria-hidden /> {saving ? 'Guardando...' : 'Guardar configuración'}
            </button>
          </div>
        </footer>
      </form>
    </section>
  );
}

// Lo ya guardado solo se puede desactivar (el backend no borra); lo nuevo se puede quitar.
function ItemControls({
  label,
  active,
  persisted,
  onToggle,
  onRemove,
}: {
  label: string;
  active: boolean;
  persisted: boolean;
  onToggle: (active: boolean) => void;
  onRemove: () => void;
}) {
  return (
    <div className={styles.itemControls}>
      <label className={styles.inlineSwitch}>
        <input type="checkbox" role="switch" aria-label={`${label} activo`} checked={active} onChange={(event) => onToggle(event.target.checked)} />
        {active ? 'Activo' : 'Inactivo'}
      </label>
      {persisted ? null : (
        <>
          <span className={styles.pending}>Sin guardar</span>
          <button type="button" className={styles.iconButton} aria-label={`Quitar ${label}`} onClick={onRemove}>
            <Trash2 size={16} aria-hidden />
          </button>
        </>
      )}
    </div>
  );
}
