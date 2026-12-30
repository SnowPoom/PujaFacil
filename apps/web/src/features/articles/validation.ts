import {
  moneySchema,
  type ArticleStatus,
  type FileKind,
  type FileStatus,
  type ReviewStatus,
} from '@pf/contracts';

/**
 * DTO locales de artículos alineados con docs/apps/contratos-base.md.
 * Los esquemas Zod del dominio se centralizan en packages/contracts/src/commercial/articles.ts en L2.
 */

export interface ArticleFileSummary {
  id: string;
  kind: FileKind;
  status: FileStatus;
  url: string;
  version: number;
}

export interface ArticlePublic {
  id: string;
  title: string;
  description: string;
  category: string;
  condition: string;
  provenance: string;
  initialPrice: string;
  status: ArticleStatus;
  photos: ArticleFileSummary[];
}

export interface ArticlePrivate extends ArticlePublic {
  certificates: ArticleFileSummary[];
  reviewStatus?: ReviewStatus | null;
  version: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface ArticleFormValues {
  title: string;
  description: string;
  category: string;
  condition: string;
  provenance: string;
  initialPrice: string;
}

export type ArticleFormErrors = Partial<Record<keyof ArticleFormValues, string>>;

export type ArticleStatusTone = 'neutral' | 'success' | 'error' | 'accent' | 'warning' | 'info';

export const ARTICLE_PUBLIC_STATUSES: readonly ArticleStatus[] = [
  'APROBADO',
  'ASOCIADO_SUBASTA',
];

export const ARTICLE_ALL_STATUSES: readonly ArticleStatus[] = [
  'BORRADOR',
  'PENDIENTE_REVISION',
  'REQUIERE_CORRECCIONES',
  'APROBADO',
  'RECHAZADO',
  'ASOCIADO_SUBASTA',
  'ARCHIVADO',
];

export const ARTICLE_EDITABLE_STATUSES: readonly ArticleStatus[] = [
  'BORRADOR',
  'REQUIERE_CORRECCIONES',
];

export const ARTICLE_STATUS_LABELS: Record<ArticleStatus, string> = {
  BORRADOR: 'Borrador',
  PENDIENTE_REVISION: 'Pendiente de revisión',
  REQUIERE_CORRECCIONES: 'Requiere correcciones',
  APROBADO: 'Aprobado',
  RECHAZADO: 'Rechazado',
  ASOCIADO_SUBASTA: 'En subasta',
  ARCHIVADO: 'Archivado',
};

export function articleStatusVariant(status: ArticleStatus): ArticleStatusTone {
  switch (status) {
    case 'APROBADO':
      return 'success';
    case 'ASOCIADO_SUBASTA':
      return 'info';
    case 'PENDIENTE_REVISION':
    case 'REQUIERE_CORRECCIONES':
      return 'accent';
    case 'RECHAZADO':
      return 'error';
    case 'BORRADOR':
    case 'ARCHIVADO':
      return 'neutral';
  }
}

export function isArticleEditable(status: ArticleStatus): boolean {
  return ARTICLE_EDITABLE_STATUSES.includes(status);
}

export function trimArticleForm(values: ArticleFormValues): ArticleFormValues {
  return {
    title: values.title.trim(),
    description: values.description.trim(),
    category: values.category.trim(),
    condition: values.condition.trim(),
    provenance: values.provenance.trim(),
    initialPrice: values.initialPrice.trim(),
  };
}

/** Valida los campos del formulario de artículo según el contrato comercial (sin parseFloat). */
export function validateArticleForm(values: ArticleFormValues): ArticleFormErrors {
  const clean = trimArticleForm(values);
  const errors: ArticleFormErrors = {};

  if (!clean.title) {
    errors.title = 'El título es obligatorio.';
  } else if (clean.title.length < 5 || clean.title.length > 100) {
    errors.title = 'El título debe tener entre 5 y 100 caracteres.';
  }

  if (!clean.description) {
    errors.description = 'La descripción es obligatoria.';
  } else if (clean.description.length < 20 || clean.description.length > 2000) {
    errors.description = 'La descripción debe tener entre 20 y 2000 caracteres.';
  }

  if (!clean.category) {
    errors.category = 'La categoría es obligatoria.';
  } else if (clean.category.length < 2 || clean.category.length > 60) {
    errors.category = 'La categoría debe tener entre 2 y 60 caracteres.';
  }

  if (!clean.condition) {
    errors.condition = 'La condición es obligatoria.';
  } else if (clean.condition.length < 3 || clean.condition.length > 80) {
    errors.condition = 'La condición debe tener entre 3 y 80 caracteres.';
  }

  if (!clean.provenance) {
    errors.provenance = 'La procedencia es obligatoria.';
  } else if (clean.provenance.length < 10 || clean.provenance.length > 1000) {
    errors.provenance = 'La procedencia debe tener entre 10 y 1000 caracteres.';
  }

  if (!clean.initialPrice) {
    errors.initialPrice = 'El precio inicial es obligatorio.';
  } else if (!moneySchema.safeParse(clean.initialPrice).success || clean.initialPrice === '0.00') {
    errors.initialPrice =
      'Ingresa un importe positivo en USD con exactamente dos decimales (ej. 150.00).';
  }

  return errors;
}

export function hasArticleFormErrors(errors: ArticleFormErrors): boolean {
  return Object.keys(errors).length > 0;
}
