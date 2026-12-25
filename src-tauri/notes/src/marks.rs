//! What you drew on a note's picture: circles and arrows. They're kept as numbers in the note, drawn on a copy of the
//! picture, and said in words for Claude.

use serde::{Deserialize, Serialize};

/// A full-size picture of a window.
pub struct Still {
    pub width: u32,
    pub height: u32,
    pub rgba: Vec<u8>,
}

/// How wide the line and its dark edge are on a picture whose longest side is 1600. The note box draws them the same
/// (`Marks.tsx`).
const LINE: f64 = 10.0;
const EDGE: f64 = 18.0;
/// How long the two sides of an arrow's head are, and how far they open.
const HEAD: f64 = 70.0;
const OPEN: f64 = 0.6;
const YELLOW: [f64; 3] = [255.0, 201.0, 60.0];
const DARK: [f64; 3] = [10.0, 12.0, 17.0];

/// Across and down the picture, from 0 to 1.
type Spot = (f64, f64);

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Shape {
    Circle,
    Arrow,
}

/// A circle fills the box between its two corners. An arrow points at `to`.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Mark {
    pub shape: Shape,
    pub from: Spot,
    pub to: Spot,
}

impl Mark {
    /// Inside the picture.
    pub fn tidy(self) -> Self {
        let inside = |(x, y): Spot| (x.clamp(0.0, 1.0), y.clamp(0.0, 1.0));
        Self { from: inside(self.from), to: inside(self.to), ..self }
    }

    /// Where it is, in words and in numbers: a picture may be shown to Claude at any size.
    pub fn in_words(&self) -> String {
        let (from, to) = (self.from, self.to);
        let percent = |part: f64| format!("{:.0}%", part * 100.0);
        match self.shape {
            Shape::Circle => {
                let middle = (f64::midpoint(from.0, to.0), f64::midpoint(from.1, to.1));
                format!(
                    "A circle around the {}: from {} to {} across the picture, and from {} to {} down.",
                    place(middle),
                    percent(from.0.min(to.0)),
                    percent(from.0.max(to.0)),
                    percent(from.1.min(to.1)),
                    percent(from.1.max(to.1)),
                )
            }
            Shape::Arrow => format!(
                "An arrow from the {} ({} across, {} down) to the {} ({} across, {} down), where it points.",
                place(from),
                percent(from.0),
                percent(from.1),
                place(to),
                percent(to.0),
                percent(to.1),
            ),
        }
    }
}

/// "top left", "middle", "bottom middle".
fn place((x, y): Spot) -> String {
    let third =
        |part: f64, names: [&'static str; 3]| names[usize::from(part > 1.0 / 3.0) + usize::from(part > 2.0 / 3.0)];
    match (third(y, ["top", "middle", "bottom"]), third(x, ["left", "middle", "right"])) {
        ("middle", "middle") => "middle".into(),
        (row, column) => format!("{row} {column}"),
    }
}

/// The picture again, with the marks on it.
pub fn drawn_on(still: &Still, marks: &[Mark]) -> Still {
    let mut marked = Still { width: still.width, height: still.height, rgba: still.rgba.clone() };
    for mark in marks {
        draw(&mut marked, mark);
    }
    marked
}

fn draw(still: &mut Still, mark: &Mark) {
    let (width, height) = (f64::from(still.width), f64::from(still.height));
    let unit = width.max(height) / 1600.0;
    let on = |(x, y): Spot| (x * width, y * height);
    let (from, to) = (on(mark.from), on(mark.to));
    let lines = match mark.shape {
        Shape::Circle => Vec::new(),
        Shape::Arrow => arrow(from, to, HEAD * unit),
    };
    let away = |at: Spot| match mark.shape {
        Shape::Circle => from_circle(at, from, to),
        Shape::Arrow => lines.iter().map(|&(a, b)| from_line(at, a, b)).fold(f64::INFINITY, f64::min),
    };
    // Only the part of the picture that the mark can be in.
    let reach = EDGE * unit / 2.0 + 1.0;
    let ends = lines.iter().flat_map(|&(a, b)| [a, b]).chain([from, to]);
    let (mut low, mut high) = (from, from);
    for (x, y) in ends {
        low = (low.0.min(x), low.1.min(y));
        high = (high.0.max(x), high.1.max(y));
    }
    let columns = (low.0 - reach).max(0.0) as u32..((high.0 + reach).ceil() as u32).min(still.width);
    let rows = (low.1 - reach).max(0.0) as u32..((high.1 + reach).ceil() as u32).min(still.height);
    for y in rows {
        for x in columns.clone() {
            let away = away((f64::from(x) + 0.5, f64::from(y) + 0.5));
            let start = (y as usize * still.width as usize + x as usize) * 4;
            let Some(pixel) = still.rgba.get_mut(start..start + 3) else { continue };
            for (colour, thick) in [(DARK, EDGE), (YELLOW, LINE)] {
                // A pixel the line only partly covers gets part of its colour, so the line is smooth.
                let covered = (thick * unit / 2.0 - away + 0.5).clamp(0.0, 1.0);
                for (part, new) in pixel.iter_mut().zip(colour) {
                    *part = (f64::from(*part) + (new - f64::from(*part)) * covered).round() as u8;
                }
            }
        }
    }
}

/// The arrow's line, and the two sides of its head. A short arrow has a smaller head.
fn arrow(from: Spot, to: Spot, head: f64) -> Vec<(Spot, Spot)> {
    let (dx, dy) = (to.0 - from.0, to.1 - from.1);
    let (long, turn) = (head.min(dx.hypot(dy) * 0.6), dy.atan2(dx));
    let side = |by: f64| (to.0 - long * (turn + by).cos(), to.1 - long * (turn + by).sin());
    vec![(from, to), (to, side(OPEN)), (to, side(-OPEN))]
}

fn from_line(at: Spot, a: Spot, b: Spot) -> f64 {
    let (along, to) = ((b.0 - a.0, b.1 - a.1), (at.0 - a.0, at.1 - a.1));
    let long = along.0 * along.0 + along.1 * along.1;
    let part = if long > 0.0 { ((to.0 * along.0 + to.1 * along.1) / long).clamp(0.0, 1.0) } else { 0.0 };
    (to.0 - along.0 * part).hypot(to.1 - along.1 * part)
}

/// How far a point is from the edge of a circle that may be wider than it's tall. It's exact enough near the edge,
/// which is all that's drawn.
fn from_circle(at: Spot, a: Spot, b: Spot) -> f64 {
    let radius = (((b.0 - a.0) / 2.0).abs().max(0.5), ((b.1 - a.1) / 2.0).abs().max(0.5));
    let to = (at.0 - f64::midpoint(a.0, b.0), at.1 - f64::midpoint(a.1, b.1));
    let near = (to.0 / radius.0).hypot(to.1 / radius.1);
    let steep = (to.0 / (radius.0 * radius.0)).hypot(to.1 / (radius.1 * radius.1));
    if steep > 0.0 { (near * (near - 1.0) / steep).abs() } else { radius.0.min(radius.1) }
}

#[cfg(test)]
mod tests {
    use super::*;

    const CIRCLE: Mark = Mark { shape: Shape::Circle, from: (0.6, 0.9), to: (0.4, 0.7) };
    const ARROW: Mark = Mark { shape: Shape::Arrow, from: (0.5, 0.5), to: (0.9, 0.5) };

    fn grey(width: u32, height: u32) -> Still {
        Still { width, height, rgba: [128u8, 128, 128, 255].repeat((width * height) as usize) }
    }

    fn pixel(still: &Still, x: u32, y: u32) -> [u8; 4] {
        let start = ((y * still.width + x) * 4) as usize;
        still.rgba[start..start + 4].try_into().unwrap()
    }

    const LIT: [u8; 4] = [255, 201, 60, 255];
    const PLAIN: [u8; 4] = [128, 128, 128, 255];

    #[test]
    fn a_circle_goes_around_and_leaves_the_middle_alone() {
        let clean = grey(1600, 900);
        let marked = drawn_on(&clean, &[CIRCLE]);
        // Its left, right, top and bottom.
        for (x, y) in [(640, 720), (959, 720), (800, 630), (800, 809)] {
            assert_eq!(pixel(&marked, x, y), LIT, "{x}, {y}");
        }
        for (x, y) in [(800, 720), (600, 600), (0, 0), (1599, 899)] {
            assert_eq!(pixel(&marked, x, y), PLAIN, "{x}, {y}");
        }
        // The dark edge, for a picture that's yellow there.
        assert!(pixel(&marked, 633, 720)[0] < 20);
        assert_eq!(pixel(&clean, 640, 720), PLAIN);
    }

    #[test]
    fn an_arrow_has_its_head_where_it_points() {
        let marked = drawn_on(&grey(1600, 900), &[ARROW]);
        assert_eq!(pixel(&marked, 1000, 450), LIT);
        assert_eq!(pixel(&marked, 1440 - 40, 450 - 27), LIT);
        assert_eq!(pixel(&marked, 800 + 40, 450 - 27), PLAIN);
    }

    #[test]
    fn a_bigger_picture_has_a_thicker_line() {
        let thick = |width: u32, height: u32| {
            let marked = drawn_on(&grey(width, height), &[ARROW]);
            (0..height).filter(|&y| pixel(&marked, width * 6 / 10, y) == LIT).count()
        };
        assert_eq!((thick(1600, 900), thick(3200, 1800)), (10, 20));
    }

    #[test]
    fn marks_at_the_edge_or_of_no_size_are_fine() {
        let edges = Mark { shape: Shape::Circle, from: (-1.0, -1.0), to: (2.0, 2.0) }.tidy();
        assert_eq!((edges.from, edges.to), ((0.0, 0.0), (1.0, 1.0)));
        let nothing = |shape| Mark { shape, from: (1.0, 1.0), to: (1.0, 1.0) };
        let marked = drawn_on(&grey(20, 10), &[edges, nothing(Shape::Circle), nothing(Shape::Arrow)]);
        assert_eq!(marked.rgba.len(), 20 * 10 * 4);
    }

    #[test]
    fn claude_reads_where_they_are() {
        let words = CIRCLE.in_words();
        assert_eq!(
            words,
            "A circle around the bottom middle: from 40% to 60% across the picture, and from 70% to 90% down."
        );
        let words = ARROW.in_words();
        assert_eq!(
            words,
            "An arrow from the middle (50% across, 50% down) to the middle right (90% across, 50% down), where it points."
        );
        assert_eq!(place((0.1, 0.1)), "top left");
    }
}
