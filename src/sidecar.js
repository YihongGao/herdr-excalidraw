/** Props of a drawing split off `beside`, which narrows itself to a side panel the first time it is shown. `opened` keeps its
 *  localStorage its own. Herdr finds that storage by the props as written, and a restart gives them back with sorted keys:
 *  keep these sorted, or the pane forgets it has narrowed and undoes the person's width. */
export const sidecar = (file, beside) => ({ beside, file, opened: Date.now(), sidecar: true });
