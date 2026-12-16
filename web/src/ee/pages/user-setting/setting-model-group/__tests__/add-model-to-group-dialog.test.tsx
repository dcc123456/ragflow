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

import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';

import { TooltipProvider } from '@/components/ui/tooltip';
import { AddModelToGroupDialog } from '../add-model-to-group-dialog';

const mockRun = jest.fn();
const mockUseModelTree = jest.fn();

jest.mock('@/ee/hooks/use-model-group-request', () => ({
  useAddModelGroupMember: () => ({ loading: false, run: mockRun }),
}));

// Stable reference: the dialog expands branches when `treeData` identity
// changes, so the mock must not hand back a fresh object on every render.
const treeData = [
  {
    id: 'provider-a',
    title: 'Provider A',
    children: [
      {
        id: 'instance-a',
        title: 'Instance A',
        children: [{ id: 'model-1', title: 'Model One' }],
      },
    ],
  },
];

jest.mock('@/components/model-tree-select', () => ({
  useModelTree: (options: unknown) => {
    mockUseModelTree(options);
    return { treeData, isFetched: true };
  },
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  // The model-type helper module pulls in the app i18n config, which registers
  // this plugin at import time.
  initReactI18next: { type: '3rdParty', init: () => {} },
}));

function chooseModel() {
  fireEvent.click(screen.getByText('Model One'));
}

function clickConfirm() {
  fireEvent.click(screen.getByRole('button', { name: 'common.confirm' }));
}

describe('AddModelToGroupDialog', () => {
  beforeEach(() => {
    mockRun.mockReset();
    mockUseModelTree.mockReset();
  });

  it('builds an inline tree with every member type and requires a model id', () => {
    render(
      <AddModelToGroupDialog
        groupId="group-id"
        members={[]}
        hideModal={jest.fn()}
      />,
    );

    expect(mockUseModelTree).toHaveBeenCalled();
    expect(mockUseModelTree.mock.lastCall?.[0]).toMatchObject({
      modelTypes: [
        'chat',
        'vlm',
        'decision',
        'embedding',
        'asr',
        'rerank',
        'tts',
        'ocr',
      ],
      requireModelId: true,
    });
    // The tree renders expanded so model leaves are reachable immediately.
    expect(screen.getByText('Model One')).toBeInTheDocument();
  });

  it('shows up to three model types inline and hides the rest behind a tooltip ellipsis', async () => {
    render(
      <AddModelToGroupDialog
        groupId="group-id"
        members={[]}
        hideModal={jest.fn()}
      />,
    );

    const renderLeafLabel = mockUseModelTree.mock.lastCall?.[0].renderLeafLabel;
    expect(typeof renderLeafLabel).toBe('function');

    const model = {
      name: 'model-one',
      provider_name: 'provider-a',
      instance_name: 'Instance A',
      // Sorted order: chat (LLM), embedding, rerank, tts, asr.
      model_type: ['chat', 'embedding', 'rerank', 'tts', 'asr'],
    };
    render(
      <TooltipProvider delayDuration={0}>
        {renderLeafLabel({ id: 'model-one', title: 'model-one' }, model)}
      </TooltipProvider>,
    );

    expect(screen.getByText('LLM')).toBeInTheDocument();
    expect(screen.getByText('Embedding')).toBeInTheDocument();
    expect(screen.getByText('Rerank')).toBeInTheDocument();
    expect(screen.queryByText('TTS')).not.toBeInTheDocument();

    const overflow = screen.getByTestId('add-model-types-overflow-model-one');
    expect(overflow).toHaveTextContent('…');

    fireEvent.focusIn(overflow);
    await waitFor(() =>
      expect(screen.getAllByText('TTS').length).toBeGreaterThan(0),
    );
    expect(screen.getAllByText('ASR').length).toBeGreaterThan(0);
  });

  it('reveals a truncated model name in a tooltip, but not a name that fits', async () => {
    render(
      <AddModelToGroupDialog
        groupId="group-id"
        members={[]}
        hideModal={jest.fn()}
      />,
    );

    const renderLeafLabel = mockUseModelTree.mock.lastCall?.[0].renderLeafLabel;
    const model = {
      name: 'a-very-long-model-name',
      provider_name: 'provider-a',
      instance_name: 'Instance A',
      model_type: ['chat'],
    };
    render(
      <TooltipProvider delayDuration={0}>
        {renderLeafLabel({ id: 'm', title: 'm' }, model)}
      </TooltipProvider>,
    );

    const nameSpan = screen.getByText('a-very-long-model-name');
    // Fits (scrollWidth === clientWidth): no tooltip on focus.
    fireEvent.focusIn(nameSpan);
    expect(screen.getAllByText('a-very-long-model-name')).toHaveLength(1);

    const scrollWidthSpy = jest
      .spyOn(Element.prototype, 'scrollWidth', 'get')
      .mockReturnValue(500);
    const clientWidthSpy = jest
      .spyOn(Element.prototype, 'clientWidth', 'get')
      .mockReturnValue(100);
    try {
      fireEvent.focusIn(nameSpan);
      await waitFor(() =>
        expect(
          screen.getAllByText('a-very-long-model-name').length,
        ).toBeGreaterThan(1),
      );
    } finally {
      scrollWidthSpy.mockRestore();
      clientWidthSpy.mockRestore();
    }
  });

  it('submits once while the first add request is still pending', async () => {
    let resolveAdd!: (code: number) => void;
    mockRun.mockImplementation(
      () =>
        new Promise<number>((resolve) => {
          resolveAdd = resolve;
        }),
    );
    const hideModal = jest.fn();
    render(
      <AddModelToGroupDialog
        groupId="group-id"
        members={[]}
        hideModal={hideModal}
      />,
    );

    chooseModel();
    clickConfirm();
    clickConfirm();

    await waitFor(() =>
      expect(mockRun).toHaveBeenCalledWith({ model_id: 'model-1' }),
    );
    expect(mockRun).toHaveBeenCalledTimes(1);
    expect(hideModal).not.toHaveBeenCalled();

    await act(async () => {
      resolveAdd(0);
      await Promise.resolve();
    });
    await waitFor(() => expect(hideModal).toHaveBeenCalledTimes(1));
  });

  it('disables a model that is already a group member', () => {
    const hideModal = jest.fn();
    render(
      <AddModelToGroupDialog
        groupId="group-id"
        members={[{ model_id: 'model-1' } as any]}
        hideModal={hideModal}
      />,
    );

    // The already-added leaf is marked disabled so it cannot be picked again.
    expect(screen.getByText('Model One').closest('button')).toBeDisabled();

    // Clicking it must not select the model, so confirm stays disabled.
    chooseModel();
    expect(
      screen.getByRole('button', { name: 'common.confirm' }),
    ).toBeDisabled();
    clickConfirm();
    expect(mockRun).not.toHaveBeenCalled();
    expect(hideModal).not.toHaveBeenCalled();
  });

  it('ignores members without a model id when checking duplicates', () => {
    render(
      <AddModelToGroupDialog
        groupId="group-id"
        members={[{ model_id: '' } as any]}
        hideModal={jest.fn()}
      />,
    );

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps the selected model after a nonzero result and allows a successful retry', async () => {
    mockRun.mockResolvedValueOnce(1).mockResolvedValueOnce(0);
    const hideModal = jest.fn();
    render(
      <AddModelToGroupDialog
        groupId="group-id"
        members={[]}
        hideModal={hideModal}
      />,
    );

    chooseModel();
    clickConfirm();

    await waitFor(() => expect(mockRun).toHaveBeenCalledTimes(1));
    expect(hideModal).not.toHaveBeenCalled();

    clickConfirm();

    await waitFor(() => expect(mockRun).toHaveBeenCalledTimes(2));
    expect(mockRun).toHaveBeenNthCalledWith(2, { model_id: 'model-1' });
    await waitFor(() => expect(hideModal).toHaveBeenCalledTimes(1));
  });

  it('keeps the selected model after a rejected request and allows a successful retry', async () => {
    mockRun
      .mockRejectedValueOnce(new Error('add failed'))
      .mockResolvedValueOnce(0);
    const hideModal = jest.fn();
    render(
      <AddModelToGroupDialog
        groupId="group-id"
        members={[]}
        hideModal={hideModal}
      />,
    );

    chooseModel();
    clickConfirm();

    await waitFor(() => expect(mockRun).toHaveBeenCalledTimes(1));
    expect(hideModal).not.toHaveBeenCalled();

    clickConfirm();

    await waitFor(() => expect(mockRun).toHaveBeenCalledTimes(2));
    expect(mockRun).toHaveBeenNthCalledWith(2, { model_id: 'model-1' });
    await waitFor(() => expect(hideModal).toHaveBeenCalledTimes(1));
  });
});
