import { DB_VERSION, LOCAL_ROOT_KEY } from '../shared/config';
const DB_NAME='temu-top-sales-local-files-v1';
import { AppError } from '../shared/errors';
import { validateLocalPath } from './paths';

type Directory = FileSystemDirectoryHandle & {
  queryPermission(options: { mode: 'read' }): Promise<PermissionState>;
  requestPermission(options: { mode: 'read' }): Promise<PermissionState>;
  entries(): AsyncIterableIterator<[string, FileSystemHandle]>;
};
const STORE = 'handles';
function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new AppError('LOCAL_STORAGE_FAILED', 'Could not open the saved-folder database.'));
    request.onblocked = () => reject(new AppError('LOCAL_STORAGE_BLOCKED', 'Close other extension pages and try choosing the folder again.'));
  });
}
async function readRoot(): Promise<Directory | undefined> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, 'readonly');
    const request = transaction.objectStore(STORE).get(LOCAL_ROOT_KEY);
    request.onsuccess = () => resolve(request.result as Directory | undefined);
    request.onerror = () => reject(new AppError('LOCAL_STORAGE_FAILED', 'Could not read the selected root folder.'));
    transaction.oncomplete = () => db.close();
    transaction.onabort = () => { db.close(); reject(new AppError('LOCAL_STORAGE_FAILED', 'Reading the selected folder was interrupted.')); };
  });
}
async function saveRoot(handle: Directory): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, 'readwrite');
    transaction.objectStore(STORE).put(handle, LOCAL_ROOT_KEY);
    transaction.oncomplete = () => { db.close(); resolve(); };
    transaction.onabort = transaction.onerror = () => { db.close(); reject(new AppError('LOCAL_STORAGE_FAILED', 'Could not remember the selected folder.')); };
  });
}

/** Invoke directly from the folder button's click handler so the picker has user activation. */
export async function chooseRootDirectory(): Promise<{ name: string }> {
  const picker = (globalThis as unknown as { showDirectoryPicker?: (options: { id: string; mode: 'read' }) => Promise<Directory> }).showDirectoryPicker;
  if (!picker) throw new AppError('FOLDER_PICKER_UNAVAILABLE', 'This Chrome context does not support folder selection. Use the full-page extension Dashboard in desktop Chrome.');
  let handle: Directory;
  try { handle = await picker.call(globalThis, { id: 'listing-queue-root', mode: 'read' }); }
  catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw new AppError('FOLDER_SELECTION_CANCELLED', 'Folder selection was cancelled.');
    throw new AppError('FOLDER_PERMISSION_DENIED', 'Chrome did not allow access to the selected folder. Try choosing it again.');
  }
  const granted = await handle.queryPermission({ mode: 'read' });
  if (granted !== 'granted') throw new AppError('FOLDER_PERMISSION_DENIED', 'Read access to the selected folder was not granted.');
  await saveRoot(handle);
  return { name: handle.name };
}

export async function getRootName(): Promise<string | undefined> { return (await readRoot())?.name; }
export async function checkRootPermission(): Promise<boolean> {
  const root = await readRoot();
  if (!root) return false;
  try { return (await root.queryPermission({ mode: 'read' })) === 'granted'; } catch { return false; }
}

export async function readLocalImage(path: string, goodsId: string): Promise<File> {
  const parts = validateLocalPath(path, goodsId);
  const root = await readRoot();
  if (!root) throw new AppError('ROOT_FOLDER_REQUIRED', 'Choose the root folder containing the Goods ID folders.');
  if ((await root.queryPermission({ mode: 'read' })) !== 'granted') {
    throw new AppError('ROOT_PERMISSION_REQUIRED', 'Read access to the root folder is no longer granted.', 'Choose the root folder again in the panel.');
  }
  try {
    let directory: FileSystemDirectoryHandle = root;
    if (!parts.length) {
      const folder = await root.getDirectoryHandle(goodsId) as Directory;
      const matches: string[] = [];
      for await (const [name, entry] of folder.entries()) {
        if (entry.kind === 'file' && /^01-main\.(?:jpe?g|png|webp|bmp|avif)$/i.test(name)) matches.push(name);
      }
      if (!matches.length) throw new AppError('IMAGE_NOT_FOUND', 'No 01-main image was found in the Goods ID folder.', `${goodsId}/01-main.png`);
      if (matches.length !== 1) throw new AppError('IMAGE_AMBIGUOUS', 'More than one 01-main image exists. Specify the exact file in the Images column.', matches.join(', '));
      return await (await folder.getFileHandle(matches[0]!)).getFile();
    }
    for (const folder of parts.slice(0, -1)) directory = await directory.getDirectoryHandle(folder);
    return await (await directory.getFileHandle(parts[parts.length - 1]!)).getFile();
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (error instanceof DOMException && error.name === 'NotAllowedError') throw new AppError('ROOT_PERMISSION_REQUIRED', 'Read access to the root folder was revoked. Choose it again.');
    throw new AppError('IMAGE_NOT_FOUND', 'Cannot read the specified image under the selected root folder.', parts.length ? parts.join('/') : `${goodsId}/01-main.*`);
  }
}
