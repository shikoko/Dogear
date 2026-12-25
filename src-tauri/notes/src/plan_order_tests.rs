use super::*;
use crate::plan_answers::Verdict;
use std::fs;
use std::time::SystemTime;

const STEPS: &str = "- Pull\n- Build\n- The bench\n";

struct Town {
    store: Store,
    _folder: tempfile::TempDir,
}

impl Town {
    fn new() -> Self {
        let folder = tempfile::tempdir().unwrap();
        let store = Store::new(folder.path().to_path_buf());
        Self { store, _folder: folder }
    }

    /// As an agent does it. `ago` is in minutes.
    fn write(&self, project: &str, name: &str, title: &str, ago: u64) {
        let folder = self.store.plans_folder(project);
        fs::create_dir_all(&folder).unwrap();
        let file = folder.join(format!("{name}.md"));
        fs::write(&file, format!("# {title}\n{STEPS}")).unwrap();
        let at = SystemTime::now() - Duration::from_secs(ago * 60);
        fs::File::options().write(true).open(file).unwrap().set_modified(at).unwrap();
    }

    /// The last one is the newest.
    fn write_all(&self, titles: &[&str]) {
        for (at, title) in titles.iter().enumerate() {
            self.write("Town", &format!("plan-{}", (b'a' + at as u8) as char), title, 60 - at as u64);
        }
    }

    fn listed(&self) -> Vec<String> {
        self.store.plans_in_order().into_iter().map(|plan| plan.plan.title).collect()
    }

    fn live(&self, project: Option<&str>) -> Option<String> {
        self.store.live_plan(project).map(|plan| plan.plan.title)
    }

    fn name(&self, title: &str) -> String {
        self.store.plans().into_iter().find(|plan| plan.plan.title == title).unwrap().name
    }

    fn go_to(&self, title: &str) {
        self.store.go_to_step("Town", &self.name(title), "build").unwrap();
    }

    fn finish(&self, project: &str, title: &str) {
        let name = self.name(title);
        for key in ["pull", "build", "the bench"] {
            self.store.answer_step(project, &name, key, Some((Verdict::Done, "")), true).unwrap();
        }
        assert_eq!(self.live(Some(project)).as_deref(), Some(title), "its results aren't copied yet");
        self.store.told_results(project, &name, &[]).unwrap();
    }
}

#[test]
fn a_title_says_which_part_it_is() {
    let part = |words: &str| part_in(words).map(|part| (part.number, part.of));
    for words in ["Rain, part 2 of 5", "Part 2 of 5: the well", "Rain (2/5)", "2/5 Rain", "feature-rain-2-of-5"] {
        assert_eq!(part(words), Some((2, Some(5))), "{words}");
    }
    for words in ["Part 2: the well", "The well, PART 2", "2. The well", "2) The well", "2: The well", "rain-part-2"] {
        assert_eq!(part(words), Some((2, None)), "{words}");
    }
    let others = [
        "Rain",
        "2 lamps",
        "0.4.12",
        "Dogear 2",
        "2026-12-24 184210 Rain",
        "24/12",
        "Part of the well",
        "feature/2-lamps",
        "",
    ];
    for words in others {
        assert_eq!(part(words), None, "{words}");
    }
}

#[test]
fn the_parts_of_a_round_are_together_and_in_order() {
    let town = Town::new();
    town.write_all(&["Snow", "Part 2 of 3: well", "Part 1 of 3: town", "Bag", "Part 3 of 3: rain"]);
    assert_eq!(town.listed(), ["Part 1 of 3: town", "Part 2 of 3: well", "Part 3 of 3: rain", "Bag", "Snow"]);
}

#[test]
fn two_rounds_arent_mixed() {
    let town = Town::new();
    town.write_all(&["1. Old town", "2. Old well", "Shops 1/2", "Shops 2/2", "1. Town", "2. Well"]);
    town.write("Garden", "weeds", "1. Weeds", 90);
    assert_eq!(
        town.listed(),
        ["1. Town", "2. Well", "Shops 1/2", "Shops 2/2", "1. Old town", "2. Old well", "1. Weeds"]
    );
}

#[test]
fn the_parts_are_tested_one_after_the_other() {
    let town = Town::new();
    let [one, two, three] = ["Rain 1/3", "Rain 2/3", "Rain 3/3"];
    town.write_all(&[one, two, three]);
    assert_eq!(town.live(Some("Town")).unwrap(), one);
    town.finish("Town", one);
    assert_eq!(town.live(Some("Town")).unwrap(), two);
    // The one you go to yourself, also after your agent changed another.
    town.go_to(three);
    town.write("Town", &town.name(two), two, 0);
    assert_eq!(town.live(Some("Town")).unwrap(), three);
    town.finish("Town", three);
    town.finish("Town", two);
    assert_eq!(town.live(None), None);
}

#[test]
fn an_older_plan_is_only_shown_if_you_go_to_it() {
    let town = Town::new();
    town.write_all(&["Snow", "Rain"]);
    assert_eq!(town.live(Some("Town")).unwrap(), "Rain");
    town.go_to("Snow");
    assert_eq!(town.live(Some("Town")).unwrap(), "Snow");
    // Reading how one went isn't going to it.
    town.store.told_results("Town", &town.name("Rain"), &[]).unwrap();
    assert_eq!(town.live(Some("Town")).unwrap(), "Snow");
    town.finish("Town", "Snow");
    assert_eq!(town.live(Some("Town")).unwrap(), "Rain");

    let town = Town::new();
    town.write_all(&["Snow", "Rain"]);
    town.finish("Town", "Rain");
    assert_eq!(town.live(Some("Town")), None, "you left that one");
}

#[test]
fn the_newest_plan_of_the_app_is_shown_until_its_results_are_copied() {
    let town = Town::new();
    town.write("Town", "old", "Old", 90);
    town.write("Town", "rain", "Rain", 60);
    town.write("Garden", "weeds", "Weeds", 30);
    let names = town.store.plans().into_iter().map(|plan| plan.name);
    assert_eq!(names.collect::<Vec<_>>(), ["weeds", "rain", "old"]);
    assert_eq!((town.live(Some("Town")).unwrap(), town.live(None).unwrap()), ("Rain".into(), "Weeds".into()));
    assert_eq!(town.store.testing("Town").unwrap().1.key, "pull");
    assert!(town.store.testing("Elsewhere").is_none());
    town.finish("Town", "Rain");
    assert_eq!(town.live(Some("Town")).unwrap(), "Weeds");
    town.finish("Garden", "Weeds");
    assert!(town.live(None).is_none());
}

#[test]
fn a_note_made_long_after_isnt_about_the_plan() {
    let town = Town::new();
    town.write("Town", "rain", "Rain", 60 * 13);
    assert!(town.store.testing("Town").is_none());
    town.store.answer_step("Town", "rain", "pull", Some((Verdict::Done, "")), true).unwrap();
    assert_eq!(town.store.testing("Town").unwrap().1.key, "build");
}

#[test]
fn a_part_never_takes_another_ones_place() {
    let town = Town::new();
    let plan = |title: &str, steps: &str| {
        let text = format!("# {title}\nBranch: feature/rain\n{steps}");
        town.store.add_plan("Town", &text, chrono::Local::now()).unwrap().name
    };
    let first = plan("Rain, part 1 of 2", STEPS);
    let second = plan("Rain, part 2 of 2", "- The well\n");
    assert_ne!(first, second);
    assert_eq!(plan("The rain, part 1 of 2", STEPS), first);
    assert_eq!(town.listed(), ["The rain, part 1 of 2", "Rain, part 2 of 2"]);
}
