import type { JSX } from 'react';
import { ClipboardPasteIcon, CopyIcon, FileTextIcon, FlipHorizontal2Icon, FlipVertical2Icon, Redo2Icon, RotateCcwIcon, RotateCwIcon, Trash2Icon, Undo2Icon } from 'lucide-react';
import { deleteSelection, copySelection, paste, type EditorState } from '../editor/state.ts';
import type { OrientationAction } from '../model/orientation.ts';
import { MenubarContent, MenubarGroup, MenubarItem, MenubarMenu, MenubarSeparator, MenubarShortcut, MenubarTrigger } from '@/components/ui/menubar';
import type { SoundEvent } from './sound.ts';

export interface EditMenuProps {
  state: EditorState;
  setState: (update: EditorState | ((editor: EditorState | null) => EditorState | null)) => void;
  editingLocked: boolean;
  running: boolean;
  titleWritable: boolean;
  deshacer: () => void;
  rehacer: () => void;
  orientSelection: (action: OrientationAction) => void;
  flash: (message: string, sonido?: SoundEvent) => void;
  setTitleBlockOpen: (open: boolean) => void;
  hintUndo: string;
  hintRedo: string;
  hintCopy: string;
  hintPaste: string;
  hintRotateRight: string;
  hintRotateLeft: string;
  hintDelete: string;
}

export function EditMenu({ state, setState, editingLocked, running, titleWritable, deshacer, rehacer, orientSelection, flash, setTitleBlockOpen, hintUndo, hintRedo, hintCopy, hintPaste, hintRotateRight, hintRotateLeft, hintDelete }: EditMenuProps): JSX.Element {
  return (
    <MenubarMenu>
      <MenubarTrigger>Editar</MenubarTrigger>
      <MenubarContent>
        <MenubarGroup>
          <MenubarItem disabled={editingLocked || state.past.length === 0} onSelect={deshacer}>
            <Undo2Icon />
            Deshacer
            <MenubarShortcut>{hintUndo}</MenubarShortcut>
          </MenubarItem>
          <MenubarItem disabled={editingLocked || state.future.length === 0} onSelect={rehacer}>
            <Redo2Icon />
            Rehacer
            <MenubarShortcut>{hintRedo}</MenubarShortcut>
          </MenubarItem>
        </MenubarGroup>
        <MenubarSeparator />
        <MenubarGroup>
          <MenubarItem
            disabled={running || state.selection.length === 0}
            onSelect={() => {
              setState((s) => (s ? copySelection(s) : s));
              flash('copiado');
            }}
          >
            <CopyIcon />
            Copiar
            <MenubarShortcut>{hintCopy}</MenubarShortcut>
          </MenubarItem>
          <MenubarItem disabled={editingLocked} onSelect={() => setState((s) => (s ? paste(s) : s))}>
            <ClipboardPasteIcon />
            Pegar
            <MenubarShortcut>{hintPaste}</MenubarShortcut>
          </MenubarItem>
        </MenubarGroup>
        <MenubarSeparator />
        <MenubarGroup>
          <MenubarItem disabled={editingLocked} onSelect={() => orientSelection('rotate-right')}>
            <RotateCwIcon />
            Girar a la derecha
            <MenubarShortcut>{hintRotateRight}</MenubarShortcut>
          </MenubarItem>
          <MenubarItem disabled={editingLocked} onSelect={() => orientSelection('rotate-left')}>
            <RotateCcwIcon />
            Girar a la izquierda
            <MenubarShortcut>{hintRotateLeft}</MenubarShortcut>
          </MenubarItem>
          <MenubarItem disabled={editingLocked} onSelect={() => orientSelection('mirror-v')}>
            <FlipVertical2Icon />
            Espejo vertical
          </MenubarItem>
          <MenubarItem disabled={editingLocked} onSelect={() => orientSelection('mirror-h')}>
            <FlipHorizontal2Icon />
            Espejo horizontal
          </MenubarItem>
          <MenubarItem variant="destructive" disabled={editingLocked || state.selection.length === 0} onSelect={() => setState(deleteSelection(state))}>
            <Trash2Icon />
            Borrar selección
            <MenubarShortcut>{hintDelete}</MenubarShortcut>
          </MenubarItem>
        </MenubarGroup>
        <MenubarSeparator />
        <MenubarGroup>
          <MenubarItem disabled={editingLocked || !titleWritable} onSelect={() => setTitleBlockOpen(true)}>
            <FileTextIcon />
            Cajetín
          </MenubarItem>
        </MenubarGroup>
      </MenubarContent>
    </MenubarMenu>
  );
}
