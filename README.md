# U2Checking

Page Review Tracker application, its database scripts, supporting documentation,
and tests.

Run the test suite with:

```sh
node --test
```

See `docs/` for the required Supabase setup and tracker maintenance details.

To enable shared checklist reordering, run
[`supabase/tracker-reorder.sql`](supabase/tracker-reorder.sql) in the Supabase
SQL editor. With the **All** filter selected, drag a point's grip or focus it
and use the up and down arrow keys. The saved order is shared with everyone.

To enable or upgrade shared page annotations, run
[`supabase/tracker-annotations.sql`](supabase/tracker-annotations.sql) in the
Supabase SQL editor. On an image page, choose **Annotate**, draw with a mouse,
pen or touch, and save with **Save** or Ctrl+S (Cmd+S on Mac). Undo removes
strokes made in the current editing session, using **Undo** or Ctrl+Z (Cmd+Z).
Cancel discards unsaved strokes.

Annotations are compact vector data, loaded for the selected page and saved
separately from the original image. Each member draws on their own layer while
seeing all members' layers. Different members can save simultaneously;
conflicting edits to the same member's layer are rejected. Saving, reopening,
or revisiting a page refreshes its layers. Replacing an image starts fresh
layers. Existing annotations from before the layer upgrade remain visible as a
read-only, unattributed layer. Annotations are not included in printouts or
the existing text-only backup.

Use **Hide annotations** or **Show annotations** to change visibility on this
device for the current session; all layers remain visible in the editor.
**Manage annotations** deletes an entire layer for everyone. Members can
delete their own layer; admins can delete any layer, including earlier
unattributed annotations. A small empty revision record remains to prevent
stale editors from restoring deleted strokes.
The annotate, visibility and layer-management controls are also available
when the page image is enlarged. In the enlarged view, drawing takes place
directly on the image; use Save or Cancel to finish.
