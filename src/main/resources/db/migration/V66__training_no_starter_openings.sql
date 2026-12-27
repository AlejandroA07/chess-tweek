-- Nothing about openings comes with the app any more (docs/specs/my-openings.md): no starter notes,
-- starter repertoires, or suggested studies. The owner's own notes, repertoires, and studies stay,
-- also the repertoires the app once created. An empty note only hid a starter note, and the seeded
-- table only recorded that the starter repertoires were created.
DELETE FROM training_opening_note WHERE trim(note_text) = '';
DROP TABLE training_repertoire_seeded;
