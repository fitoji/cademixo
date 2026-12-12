import type { JSX } from 'react';
import { BookOpenIcon, DownloadIcon, FolderOpenIcon, FilePlusIcon, PaletteIcon, RotateCcwIcon, SaveAllIcon, SaveIcon, UploadIcon } from 'lucide-react';
import { SAMPLES, loadSample } from './samples.ts';
import { cadFileName } from '../format/filename.ts';
import { MenubarContent, MenubarGroup, MenubarItem, MenubarMenu, MenubarSeparator, MenubarShortcut, MenubarSub, MenubarSubContent, MenubarSubTrigger, MenubarTrigger } from '@/components/ui/menubar';
import { cue } from './sound.ts';

export interface FileMenuProps {
  fileName: string;
  titleWritable: boolean;
  hintSave: string;
  hintSaveAs: string;
  newProject: () => void;
  openDocument: () => Promise<void>;
  openLoaded: (text: string, name: string) => boolean;
  saveDocument: (mode: 'save' | 'save-as', target?: 'cade' | 'mixo') => Promise<unknown>;
  exportToCade: () => Promise<void>;
  openRecovery: () => Promise<void>;
  importComponentShortcuts: () => void;
  exportComponentShortcuts: () => void;
  setProjectSettingsOpen: (open: boolean) => void;
}

export function FileMenu({ fileName, titleWritable, hintSave, hintSaveAs, newProject, openDocument, openLoaded, saveDocument, exportToCade, openRecovery, importComponentShortcuts, exportComponentShortcuts, setProjectSettingsOpen }: FileMenuProps): JSX.Element {
  return (
    <MenubarMenu>
      <MenubarTrigger>Archivo</MenubarTrigger>
      <MenubarContent>
        <MenubarGroup>
          <MenubarItem onSelect={newProject}>
            <FilePlusIcon />
            Nuevo
          </MenubarItem>
          <MenubarItem onSelect={() => void openDocument()}>
            <FolderOpenIcon />
            Abrir…
          </MenubarItem>
          <MenubarSub>
            <MenubarSubTrigger>
              <BookOpenIcon />
              Ejemplos
            </MenubarSubTrigger>
            <MenubarSubContent>
              <MenubarGroup>
                {SAMPLES.map((s) => (
                  <MenubarItem
                    key={s.name}
                    onSelect={() => {
                      void loadSample(s).then((text) => {
                        if (openLoaded(text, s.name)) cue('abrir archivo');
                      });
                    }}
                  >
                    {s.label}
                    {cadFileName(fileName) === cadFileName(s.name) && <MenubarShortcut>actual</MenubarShortcut>}
                  </MenubarItem>
                ))}
              </MenubarGroup>
            </MenubarSubContent>
          </MenubarSub>
        </MenubarGroup>
        <MenubarSeparator />
        <MenubarGroup>
          <MenubarItem onSelect={() => void saveDocument('save')}>
            <SaveIcon />
            Guardar
            <MenubarShortcut>{hintSave}</MenubarShortcut>
          </MenubarItem>
          <MenubarSub>
            <MenubarSubTrigger>
              <SaveAllIcon />
              Guardar como
              <MenubarShortcut>{hintSaveAs}</MenubarShortcut>
            </MenubarSubTrigger>
            <MenubarSubContent>
              <MenubarItem onSelect={() => void saveDocument('save-as', 'cade')}>
                Esquema CADe (.cad)
              </MenubarItem>
              <MenubarItem onSelect={() => void saveDocument('save-as', 'mixo')}>
                Proyecto cadeMixo (.mixo)
              </MenubarItem>
            </MenubarSubContent>
          </MenubarSub>
          <MenubarItem onSelect={() => void exportToCade()}>
            <DownloadIcon />
            Exportar para CADe…
          </MenubarItem>
          <MenubarItem onSelect={() => void openRecovery()}>
            <RotateCcwIcon />
            Recuperar versión…
          </MenubarItem>
        </MenubarGroup>
        <MenubarSeparator />
        <MenubarGroup>
          <MenubarItem onSelect={importComponentShortcuts}>
            <UploadIcon />
            Importar atajos…
          </MenubarItem>
          <MenubarItem onSelect={exportComponentShortcuts}>
            <DownloadIcon />
            Exportar atajos
          </MenubarItem>
        </MenubarGroup>
        <MenubarSeparator />
        <MenubarGroup>
          <MenubarItem disabled={!titleWritable} onSelect={() => setProjectSettingsOpen(true)}>
            <PaletteIcon />
            Configuración del proyecto…
          </MenubarItem>
        </MenubarGroup>
      </MenubarContent>
    </MenubarMenu>
  );
}
