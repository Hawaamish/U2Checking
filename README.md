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

To show who added each checklist point, run
[`supabase/tracker-item-authorship.sql`](supabase/tracker-item-authorship.sql)
in the Supabase SQL editor. New points get a subtle tint in their creator's
assigned member color, and hovering over the reorder grip shows the creator's
name. Point creators and admins can edit or remove a point; other members
cannot change its text or remove it. All members can check and uncheck any
point. Existing points with no recorded creator have text and removal
restricted to admins. Re-run the script to install the database-side permission
check as well as the UI restrictions.

To enable or upgrade shared page annotations, run
[`supabase/tracker-annotations.sql`](supabase/tracker-annotations.sql) in the
Supabase SQL editor; this also adds a `color` column to `members`. On an image
page, choose **Annotate**, draw with a mouse, pen or touch, and save with
**Save** or Ctrl+S (Cmd+S on Mac). **Eraser** removes whole strokes from your
own layer where you drag; it does not affect other members' layers. **Undo**
reverses the latest drawing or erasing operation, using **Undo** or Ctrl+Z
(Cmd+Z). Cancel discards unsaved changes.

Every member draws in one fixed color assigned by an admin in **Members**
(a palette of ten colors, such as blue or red), so each member's marks stay
identifiable without choosing a pen color per stroke. All strokes use the
same, smallest pen size; there is no stroke width or color picker in the
annotation toolbar. Previously saved annotations are preserved: their
original per-stroke colors and widths remain visible, and editing a layer
does not replace that styling. New strokes use the assigned member color and
smallest size. On a touch device, press and hold briefly before dragging to
draw a straight line, rectangle or circle instead of a freehand stroke — the
drag snaps to whichever of those shapes it best matches, like the shape tools
in note-taking apps. A quick drag without holding still draws freehand as
before.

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
**Manage annotations** deletes an entire layer for everyone, and lists each
layer with its owner's assigned color. Members can delete their own layer;
admins can delete any layer, including earlier unattributed annotations. A
small empty revision record remains to prevent stale editors from restoring
deleted strokes.
The annotate, visibility and layer-management controls are also available
when the page image is enlarged. In the enlarged view, drawing takes place
directly on the image; use Save or Cancel to finish.
