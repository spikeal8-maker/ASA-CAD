import { kompasShell } from './kompasShellStore';
import type { KompasMenuItem } from './kompasMenuTypes';

/** A real submenu or a shell callback can be available without a registry ID. */
export function menuDisabledReason(item: KompasMenuItem): string | undefined {
  if (item.d) return 'Недоступно в текущем режиме';
  if (item.s || item.a) return undefined;
  if (!item.id) return 'Команда пока не реализована в ASA-CAD';
  const commands = kompasShell.commands;
  switch (commands.status(item.id)) {
    case 'implemented': return commands.unavailable(item.id);
    case 'deferred': return 'Реализация команды отложена';
    case 'planned': return 'Команда запланирована, но пока недоступна';
    default: return 'Команда пока не реализована в ASA-CAD';
  }
}
