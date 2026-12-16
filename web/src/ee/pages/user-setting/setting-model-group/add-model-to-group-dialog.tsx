//
//  Copyright (c) 2026 InfiniFlow. All rights reserved.
//
//  RAGFlow Enterprise Edition — Proprietary and Confidential.
//
//  This file is part of the RAGFlow Enterprise Edition and is licensed,
//  not sold, under the RAGFlow Enterprise Commercial License Agreement.
//  Unauthorized copying, modification, distribution, or disclosure of this
//  file, via any medium, is strictly prohibited.
//
//  Portions of this file may incorporate code from RAGFlow Community Edition,
//  which is licensed under the Apache License, Version 2.0.
//
//  For commercial licensing inquiries: sales@infiniflow.ai
//

import { useModelTree } from '@/components/model-tree-select';
import { LlmIcon } from '@/components/svg-icon';
import type { TreeSelectNode } from '@/components/tree-select';
import { collectBranchIds } from '@/components/tree-select-utils';
import { Button, ButtonLoading } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { useAddModelGroupMember } from '@/ee/hooks/use-model-group-request';
import type { IModelGroupMember } from '@/ee/interfaces/database/model-group';
import type { IAddedModel } from '@/interfaces/database/llm';
import { cn } from '@/lib/utils';
import {
  mapModelKey,
  sortModelTypes,
} from '@/pages/user-setting/setting-model/instance-card/available-models';
import { getRealModelName } from '@/utils/llm-util';
import { Check, ChevronDown, ChevronRight } from 'lucide-react';
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

/** Max model-type tags shown inline; the rest collapse behind an ellipsis. */
const MAX_VISIBLE_MODEL_TYPES = 3;

const MODEL_TYPE_BADGE_CLASS =
  'px-1.5 py-0.5 text-[10px] bg-bg-card text-text-secondary rounded-md';

/**
 * Model-type tags for a tree leaf: at most three inline, with the remaining
 * types revealed in a tooltip when hovering the overflow ellipsis.
 */
function ModelTypeTags({
  types,
  overflowTestId,
}: {
  types: string[];
  overflowTestId: string;
}) {
  if (types.length === 0) return null;
  const sorted = sortModelTypes(types);
  const visible = sorted.slice(0, MAX_VISIBLE_MODEL_TYPES);
  const hidden = sorted.slice(MAX_VISIBLE_MODEL_TYPES);

  return (
    <span className="flex flex-shrink-0 items-center gap-1">
      {visible.map((type) => (
        <span key={type} className={MODEL_TYPE_BADGE_CLASS}>
          {mapModelKey[type as keyof typeof mapModelKey] || type}
        </span>
      ))}
      {hidden.length > 0 && (
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              className={cn(MODEL_TYPE_BADGE_CLASS, 'cursor-default')}
              data-testid={overflowTestId}
            >
              …
            </span>
          </TooltipTrigger>
          <TooltipContent>
            <div className="flex flex-wrap gap-1 max-w-[16rem]">
              {hidden.map((type) => (
                <span key={type} className={MODEL_TYPE_BADGE_CLASS}>
                  {mapModelKey[type as keyof typeof mapModelKey] || type}
                </span>
              ))}
            </div>
          </TooltipContent>
        </Tooltip>
      )}
    </span>
  );
}

/**
 * Truncated single-line text that reveals its full value in a tooltip when
 * hovered — only if the text is actually overflowing, so rows with short
 * names stay quiet.
 */
function TruncatedText({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);

  const handleOpenChange = useCallback((next: boolean) => {
    if (!next) {
      setOpen(false);
      return;
    }
    const el = ref.current;
    setOpen(Boolean(el && el.scrollWidth > el.clientWidth));
  }, []);

  return (
    <Tooltip open={open} onOpenChange={handleOpenChange}>
      <TooltipTrigger asChild>
        <span ref={ref} className={className}>
          {text}
        </span>
      </TooltipTrigger>
      <TooltipContent>{text}</TooltipContent>
    </Tooltip>
  );
}

/**
 * Leaf label mirroring the default model tree option (provider icon, model
 * name, instance name) plus the model's type tags. Module-level so the
 * memoized tree keeps a stable identity across renders.
 */
function renderModelLeafLabel(_node: TreeSelectNode, model: IAddedModel) {
  const modelName = getRealModelName(model.name);
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <LlmIcon
        name={model.provider_name}
        width={22}
        height={22}
        imgClass="size-[22px] flex-shrink-0"
      />
      <TruncatedText text={modelName} className="font-medium truncate" />
      {model.instance_name && (
        <TruncatedText
          text={model.instance_name}
          className="text-text-secondary truncate"
        />
      )}
      <ModelTypeTags
        types={model.model_type ?? []}
        overflowTestId={`add-model-types-overflow-${modelName}`}
      />
    </span>
  );
}

const ModelGroupMemberModelTypes = [
  'chat',
  'vlm',
  'decision',
  'embedding',
  'asr',
  'rerank',
  'tts',
  'ocr',
];

interface InlineModelTreeProps {
  nodes: TreeSelectNode[];
  value: string;
  expandedIds: Set<string>;
  disabledIds: Set<string>;
  onChange: (id: string) => void;
  onToggle: (id: string) => void;
}

/**
 * Always-expanded model tree rendered directly inside the dialog body,
 * mirroring the "Add model" design: provider groups, instance container rows,
 * model leaves with a checkmark on the selected one.
 */
function InlineModelTree({
  nodes,
  value,
  expandedIds,
  disabledIds,
  onChange,
  onToggle,
}: InlineModelTreeProps) {
  const renderNodes = (list: TreeSelectNode[], level: number): ReactNode =>
    list.map((node) => {
      const hasChildren = Boolean(node.children?.length);
      const expanded = expandedIds.has(node.id);
      const selected = value === node.id;

      if (!hasChildren) {
        const disabled = disabledIds.has(node.id);
        return (
          <button
            key={node.id}
            type="button"
            disabled={disabled}
            onClick={disabled ? undefined : () => onChange(node.id)}
            className={cn(
              'flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors',
              disabled
                ? 'cursor-not-allowed opacity-50'
                : cn(
                    'text-text-primary hover:bg-card-soft',
                    selected && 'bg-bg-card',
                  ),
            )}
          >
            <span className="min-w-0 flex-1 truncate">
              {node.label ?? node.title}
            </span>
            {(disabled || selected) && (
              <Check className="size-4 flex-shrink-0" />
            )}
          </button>
        );
      }

      const chevron = expanded ? (
        <ChevronDown className="size-4 flex-shrink-0" />
      ) : (
        <ChevronRight className="size-4 flex-shrink-0" />
      );

      return (
        <div key={node.id}>
          {level === 0 ? (
            <button
              type="button"
              onClick={() => onToggle(node.id)}
              className="flex items-center gap-1.5 py-2 text-sm font-medium text-text-secondary transition-colors hover:text-text-primary"
            >
              <span className="truncate">{node.label ?? node.title}</span>
              {chevron}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onToggle(node.id)}
              className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm text-text-primary transition-colors hover:bg-card-soft"
            >
              <span className="min-w-0 flex-1 truncate">
                {node.label ?? node.title}
              </span>
              {chevron}
            </button>
          )}
          {expanded && node.children && (
            <div className="ml-3 border-l border-border-button pl-4">
              {renderNodes(node.children, level + 1)}
            </div>
          )}
        </div>
      );
    });

  return <div className="space-y-0.5">{renderNodes(nodes, 0)}</div>;
}

export function AddModelToGroupDialog({
  groupId,
  members,
  hideModal,
}: {
  groupId: string;
  members: IModelGroupMember[];
  hideModal: () => void;
}) {
  const { t } = useTranslation();
  const [modelId, setModelId] = useState('');
  const submittingRef = useRef(false);
  const { loading, run } = useAddModelGroupMember(groupId);
  const { treeData, isFetched } = useModelTree({
    modelTypes: ModelGroupMemberModelTypes,
    requireModelId: true,
    renderLeafLabel: renderModelLeafLabel,
  });
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() =>
    collectBranchIds(treeData),
  );
  const duplicate =
    Boolean(modelId) && members.some((member) => member.model_id === modelId);
  // Models already in the group are shown disabled in the tree so they cannot
  // be picked again; the duplicate guard above remains as a submit safety net.
  const addedModelIds = useMemo(
    () =>
      new Set(
        members
          .map((member) => member.model_id)
          .filter((id): id is string => Boolean(id)),
      ),
    [members],
  );

  // Expand every branch whenever the (async-loaded) tree changes so the whole
  // hierarchy is visible, matching the always-expanded design. Render-phase
  // adjustment (the pattern used by TreeSelect) instead of an effect so the
  // expansion settles before paint.
  const [prevTreeData, setPrevTreeData] = useState(treeData);
  if (treeData !== prevTreeData) {
    setPrevTreeData(treeData);
    setExpandedIds(collectBranchIds(treeData));
  }

  const handleModelChange = useCallback((value: string) => {
    setModelId(value);
  }, []);

  const handleToggle = useCallback((id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const handleSubmit = useCallback(async () => {
    if (!modelId || duplicate || loading || submittingRef.current) return;
    submittingRef.current = true;
    try {
      const code = await run({ model_id: modelId });
      if (code === 0) hideModal();
    } catch {
      // The request layer reports the error; preserve the selected model.
    } finally {
      submittingRef.current = false;
    }
  }, [duplicate, hideModal, loading, modelId, run]);

  const showEmpty = isFetched && treeData.length === 0;

  return (
    <Dialog open onOpenChange={hideModal}>
      <DialogContent className="sm:max-w-[640px]" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>
            {t('setting.modelGroupPage.addMemberTitle')}
          </DialogTitle>
        </DialogHeader>
        <div className="min-h-0 min-w-0">
          <p className="mb-3 text-base font-semibold text-text-primary">
            {t('setting.modelGroupPage.selectModelLabel')}
          </p>
          <div className="max-h-[360px] overflow-auto pr-1">
            {showEmpty ? (
              <div className="py-6 text-center text-sm text-text-secondary">
                {t('common.noData')}
              </div>
            ) : (
              <InlineModelTree
                nodes={treeData}
                value={modelId}
                expandedIds={expandedIds}
                disabledIds={addedModelIds}
                onChange={handleModelChange}
                onToggle={handleToggle}
              />
            )}
          </div>
        </div>
        {duplicate && (
          <p role="alert" className="text-sm text-state-error">
            {t('setting.modelGroupPage.memberAlreadyAdded')}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={hideModal}>
            {t('common.cancel')}
          </Button>
          <ButtonLoading
            loading={loading}
            disabled={!modelId || duplicate}
            onClick={handleSubmit}
          >
            {t('common.confirm')}
          </ButtonLoading>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
