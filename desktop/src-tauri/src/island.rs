//! Where the floating pill goes. Everything here is in physical pixels, so
//! displays with different scales cannot disagree about a position.

/// Transparent space around the pill for its shadow, in logical pixels.
pub const MARGIN: f64 = 8.0;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Point {
    /// The pill's horizontal centre.
    pub x: f64,
    /// The pill's bottom edge, which stays put while the pill grows.
    pub y: f64,
}

/// A display's work area.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Screen {
    pub left: f64,
    pub top: f64,
    pub right: f64,
    pub bottom: f64,
    pub scale: f64,
}

#[derive(Debug, PartialEq)]
pub struct Frame {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

/// The visible pill in logical pixels. styles.css draws the same sizes.
pub fn size(mode: &str) -> Option<(f64, f64)> {
    match mode {
        "compact" => Some((156.0, 40.0)),
        "live" => Some((264.0, 46.0)),
        "peek" => Some((344.0, 108.0)),
        "expanded" => Some((360.0, 460.0)),
        _ => None,
    }
}

/// Corner diameter of the window, concentric with the shape inside it.
pub fn corner(mode: &str) -> f64 {
    match mode {
        "compact" => 56.0,
        "live" => 62.0,
        "peek" => 64.0,
        _ => 60.0,
    }
}

/// Bottom centre, just above the taskbar.
pub fn home(screen: &Screen) -> Point {
    Point {
        x: (screen.left + screen.right) / 2.0,
        y: screen.bottom - 16.0 * screen.scale,
    }
}

/// The display that holds the pill, or the nearest one once it is unplugged.
pub fn screen_for(anchor: Option<Point>, screens: &[Screen]) -> Option<Screen> {
    let Some(point) = anchor else {
        return screens.first().copied();
    };
    let distance = |s: &Screen| {
        let dx = (s.left - point.x).max(point.x - s.right).max(0.0);
        let dy = (s.top - point.y).max(point.y - s.bottom).max(0.0);
        dx * dx + dy * dy
    };
    screens
        .iter()
        .min_by(|a, b| distance(a).total_cmp(&distance(b)))
        .copied()
}

/// The window frame, margin included, kept inside the work area.
pub fn place(anchor: Point, (width, height): (f64, f64), screen: &Screen) -> Frame {
    let gap = 8.0 * screen.scale;
    let margin = MARGIN * screen.scale;
    let width = (width * screen.scale).min(screen.right - screen.left - 2.0 * gap);
    let height = (height * screen.scale).min(screen.bottom - screen.top - 2.0 * gap);
    let hold = |value: f64, low: f64, high: f64| value.min(high).max(low);
    let x = hold(
        anchor.x - width / 2.0,
        screen.left + gap,
        screen.right - width - gap,
    );
    let y = hold(
        anchor.y - height,
        screen.top + gap,
        screen.bottom - height - gap,
    );
    Frame {
        x: (x - margin).round(),
        y: (y - margin).round(),
        width: (width + 2.0 * margin).round(),
        height: (height + 2.0 * margin).round(),
    }
}

// Settings have always stored the top left corner of a 112 by 32 pill in
// logical pixels. Keeping that meaning lets every version share the file.
const SAVED: (f64, f64) = (56.0, 32.0);

pub fn from_saved(x: f64, y: f64, screens: &[Screen]) -> Option<Point> {
    if !x.is_finite() || !y.is_finite() || (x == -1.0 && y == -1.0) {
        return None;
    }
    let (x, y) = (x + SAVED.0, y + SAVED.1);
    let screen = screens
        .iter()
        .find(|s| {
            x >= s.left / s.scale
                && x <= s.right / s.scale
                && y >= s.top / s.scale
                && y <= s.bottom / s.scale
        })
        .or(screens.first())?;
    Some(Point {
        x: x * screen.scale,
        y: y * screen.scale,
    })
}

pub fn to_saved(point: Point, screen: &Screen) -> (i32, i32) {
    (
        (point.x / screen.scale - SAVED.0).round() as i32,
        (point.y / screen.scale - SAVED.1).round() as i32,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    const LAPTOP: Screen = Screen {
        left: 0.0,
        top: 0.0,
        right: 1920.0,
        bottom: 1032.0,
        scale: 1.25,
    };
    const MONITOR: Screen = Screen {
        left: 1920.0,
        top: -200.0,
        right: 4480.0,
        bottom: 1200.0,
        scale: 1.0,
    };

    #[test]
    fn the_pill_grows_upwards_from_a_fixed_bottom_edge() {
        let anchor = home(&LAPTOP);
        let compact = place(anchor, size("compact").unwrap(), &LAPTOP);
        let live = place(anchor, size("live").unwrap(), &LAPTOP);
        let bottom = |f: &Frame| f.y + f.height;
        let centre = |f: &Frame| f.x + f.width / 2.0;
        assert!((bottom(&compact) - bottom(&live)).abs() <= 1.0);
        assert!((centre(&compact) - centre(&live)).abs() <= 1.0);
        assert!((centre(&compact) - 960.0).abs() <= 1.0);
        assert!(bottom(&compact) <= LAPTOP.bottom);
    }

    #[test]
    fn a_pill_dropped_on_a_second_display_stays_there() {
        let dropped = Point {
            x: 3000.0,
            y: 400.0,
        };
        let screen = screen_for(Some(dropped), &[LAPTOP, MONITOR]).unwrap();
        assert_eq!(screen, MONITOR);
        let frame = place(dropped, size("expanded").unwrap(), &screen);
        assert!(frame.x > 1920.0 && frame.y >= -200.0);
    }

    #[test]
    fn an_unplugged_display_brings_the_pill_back_into_view() {
        let dropped = Point {
            x: 3000.0,
            y: 400.0,
        };
        let screen = screen_for(Some(dropped), &[LAPTOP]).unwrap();
        let frame = place(dropped, size("live").unwrap(), &screen);
        assert!(frame.x >= 0.0 && frame.x + frame.width <= 1920.0);
    }

    #[test]
    fn a_panel_never_leaves_a_short_screen() {
        let short = Screen {
            bottom: 400.0,
            scale: 1.0,
            ..LAPTOP
        };
        let frame = place(home(&short), size("expanded").unwrap(), &short);
        assert!(frame.y >= 0.0 && frame.y + frame.height <= 400.0);
    }

    #[test]
    fn saved_positions_keep_their_meaning_across_versions() {
        // 0.8.0 stored the corner of its 112 by 32 pill at this place.
        let point = from_saved(712.0, 780.0, &[LAPTOP, MONITOR]).unwrap();
        assert_eq!(
            point,
            Point {
                x: 768.0 * 1.25,
                y: 812.0 * 1.25
            }
        );
        assert_eq!(to_saved(point, &LAPTOP), (712, 780));
        let far = Point {
            x: 3000.0,
            y: 400.0,
        };
        let (x, y) = to_saved(far, &MONITOR);
        assert_eq!(
            from_saved(x as f64, y as f64, &[LAPTOP, MONITOR]),
            Some(far)
        );
        assert_eq!(from_saved(-1.0, -1.0, &[LAPTOP]), None);
        assert_eq!(from_saved(f64::NAN, 3.0, &[LAPTOP]), None);
    }
}
