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

/// A resting window is a drop this wide, and every line is this high.
pub const DROP: f64 = 36.0;
/// Opened, and the longest a line can get.
pub const OPEN: (f64, f64) = (320.0, 112.0);

/// The visible window in logical pixels. `island-state.ts` has the same sizes.
/// A line is as long as its words, so the page measures it.
pub fn size(mode: &str, width: Option<f64>) -> Option<(f64, f64)> {
    match mode {
        "compact" => Some((DROP, DROP)),
        "line" => {
            let width = width.filter(|width| width.is_finite()).unwrap_or(DROP);
            Some((width.clamp(DROP, OPEN.0), DROP))
        }
        "expanded" => Some(OPEN),
        _ => None,
    }
}

/// Corner diameter of the window: a full circle around the drop. Just small
/// enough to leave the square corners of the pixel and terminal themes whole.
pub const CORNER: f64 = DROP + 2.0 * MARGIN;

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

/// A frame as its own window sees it, from that window's corner.
pub fn within(frame: &Frame, room: &Frame) -> Frame {
    Frame {
        x: frame.x - room.x,
        y: frame.y - room.y,
        width: frame.width,
        height: frame.height,
    }
}

/// How far the anchor is from where the window put it: to the right of the
/// window's centre, and above its bottom edge. Both are zero unless the edge of
/// a screen is in the way. In logical pixels, for the page.
pub fn lean(anchor: Point, frame: &Frame, scale: f64) -> (f64, f64) {
    let bottom = frame.y + frame.height - MARGIN * scale;
    let near = |value: f64| {
        // Less than a pixel is rounding, not an edge.
        if value.abs() < 1.0 {
            0.0
        } else {
            value / scale
        }
    };
    (
        near(anchor.x - (frame.x + frame.width / 2.0)),
        near(bottom - anchor.y),
    )
}

/// Where a window belongs after it was dragged. Near the side of a screen it
/// belongs to that side, so that the small drop can rest in a corner too.
pub fn dropped(frame: &Frame, screen: &Screen) -> Point {
    let margin = MARGIN * screen.scale;
    let (left, right) = (frame.x + margin, frame.x + frame.width - margin);
    let near = 20.0 * screen.scale;
    let inset = (8.0 + DROP / 2.0) * screen.scale;
    let x = if left < screen.left + near {
        screen.left + inset
    } else if right > screen.right - near {
        screen.right - inset
    } else {
        (left + right) / 2.0
    };
    Point {
        x,
        y: frame.y + frame.height - margin,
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
        let compact = place(anchor, size("compact", None).unwrap(), &LAPTOP);
        let live = place(anchor, size("line", Some(222.0)).unwrap(), &LAPTOP);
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
        let frame = place(dropped, size("expanded", None).unwrap(), &screen);
        assert!(frame.x > 1920.0 && frame.y >= -200.0);
    }

    #[test]
    fn an_unplugged_display_brings_the_pill_back_into_view() {
        let dropped = Point {
            x: 3000.0,
            y: 400.0,
        };
        let screen = screen_for(Some(dropped), &[LAPTOP]).unwrap();
        let frame = place(dropped, size("line", Some(264.0)).unwrap(), &screen);
        assert!(frame.x >= 0.0 && frame.x + frame.width <= 1920.0);
    }

    #[test]
    fn a_panel_never_leaves_a_short_screen() {
        let short = Screen {
            bottom: 90.0,
            scale: 1.0,
            ..LAPTOP
        };
        let frame = place(home(&short), size("expanded", None).unwrap(), &short);
        assert!(frame.y >= 0.0 && frame.y + frame.height <= 90.0);
    }

    #[test]
    fn a_line_is_never_shorter_than_the_drop_or_longer_than_the_open_window() {
        assert_eq!(size("line", Some(222.0)), Some((222.0, 36.0)));
        assert_eq!(size("line", Some(4.0)), Some((36.0, 36.0)));
        assert_eq!(size("line", Some(9000.0)), Some((320.0, 36.0)));
        assert_eq!(size("line", Some(f64::NAN)), Some((36.0, 36.0)));
        assert_eq!(size("panel", None), None);
    }

    #[test]
    fn the_page_learns_where_the_drop_is_when_an_edge_moves_the_window() {
        let middle = home(&LAPTOP);
        let open = size("expanded", None).unwrap();
        assert_eq!(
            lean(middle, &place(middle, open, &LAPTOP), LAPTOP.scale),
            (0.0, 0.0)
        );
        // A drop in the top right corner opens to the left and downwards.
        let corner = Point {
            x: LAPTOP.right - 26.0 * 1.25,
            y: 44.0 * 1.25,
        };
        let frame = place(corner, open, &LAPTOP);
        let (right, up) = lean(corner, &frame, LAPTOP.scale);
        assert!((right - (160.0 - 18.0)).abs() <= 1.0, "{right}");
        assert!((up - (112.0 - 36.0)).abs() <= 1.0, "{up}");
    }

    #[test]
    fn every_line_lies_inside_the_room_of_the_opened_window() {
        for anchor in [
            home(&LAPTOP),
            Point { x: 32.0, y: 60.0 },
            Point {
                x: LAPTOP.right - 32.0,
                y: 700.0,
            },
        ] {
            let room = place(anchor, OPEN, &LAPTOP);
            for width in [36.0, 159.0, 222.0, 320.0] {
                let line = within(&place(anchor, (width, DROP), &LAPTOP), &room);
                assert!(line.x >= 0.0 && line.y >= 0.0, "{line:?}");
                assert!(line.x + line.width <= room.width + 1.0, "{line:?}");
                assert!(line.y + line.height <= room.height + 1.0, "{line:?}");
            }
        }
    }

    #[test]
    fn a_drop_can_rest_in_a_corner_though_its_line_was_dragged_there() {
        let line = size("line", Some(166.0)).unwrap();
        let over_the_edge = Frame {
            x: 1920.0 - 190.0,
            y: 500.0,
            width: (line.0 + 16.0) * 1.25,
            height: (line.1 + 16.0) * 1.25,
        };
        let point = dropped(&over_the_edge, &LAPTOP);
        let rest = place(point, size("compact", None).unwrap(), &LAPTOP);
        let edge = rest.x + rest.width - MARGIN * 1.25;
        assert!((edge - (1920.0 - 8.0 * 1.25)).abs() <= 1.0, "{edge}");
        // Anywhere else it stays under the middle of the line.
        let free = Frame {
            x: 600.0,
            ..over_the_edge
        };
        assert_eq!(dropped(&free, &LAPTOP).x, 600.0 + free.width / 2.0);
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
