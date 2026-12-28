-- What a harvest does with a plant (T114) is only added to: a new answer is a new row, like plant_places.
CREATE TRIGGER plant_choices_only_added BEFORE UPDATE OR DELETE ON plant_choices FOR EACH ROW EXECUTE FUNCTION plants_only_added();
