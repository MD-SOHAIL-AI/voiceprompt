//! How large the main window opens and how large its contents are drawn.
//! Everything is in physical pixels unless a name says otherwise.

use serde::{Deserialize, Serialize};

/// The smallest window, in logical pixels. tauri.conf.json has the same.
pub const SMALLEST: (f64, f64) = (640.0, 420.0);
/// Every page is drawn for about this much room and then scaled to the window.
const PAGE: (f64, f64) = (1000.0, 640.0);

/// A display without its taskbar.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Area {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub scale: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Place {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub maximized: bool,
}

/// A comfortable window in the middle of a display it has never been on.
pub fn first(area: &Area) -> Place {
    let logical = (area.width / area.scale, area.height / area.scale);
    let height = (logical.1 * 0.86).clamp(SMALLEST.1, 980.0);
    let width = (logical.0 * 0.78)
        .clamp(860.0, 1480.0)
        .min(height * 1.72)
        .max(SMALLEST.0);
    centred(area, width * area.scale, height * area.scale, false)
}

fn centred(area: &Area, width: f64, height: f64, maximized: bool) -> Place {
    let (width, height) = (width.min(area.width), height.min(area.height));
    Place {
        x: (area.x + (area.width - width) / 2.0).round(),
        y: (area.y + (area.height - height) / 2.0).round(),
        width: width.round(),
        height: height.round(),
        maximized,
    }
}

/// Where the window was last time, made to fit the displays there are now.
pub fn again(last: Option<Place>, areas: &[Area]) -> Option<Place> {
    let fallback = areas.first()?;
    let Some(last) = last.filter(|p| {
        [p.x, p.y, p.width, p.height].iter().all(|n| n.is_finite())
            && p.width >= 100.0
            && p.height >= 100.0
    }) else {
        return Some(first(fallback));
    };
    // The title bar has to be within reach, or the window could not be moved.
    let (x, y) = (last.x + last.width / 2.0, last.y + 16.0);
    let Some(area) = areas.iter().find(|area| {
        x >= area.x && x < area.x + area.width && y >= area.y && y < area.y + area.height
    }) else {
        return Some(centred(fallback, last.width, last.height, last.maximized));
    };
    let (width, height) = (last.width.min(area.width), last.height.min(area.height));
    Some(Place {
        x: last.x.clamp(area.x, area.x + area.width - width),
        y: last.y.clamp(area.y, area.y + area.height - height),
        width,
        height,
        maximized: last.maximized,
    })
}

/// How large the contents are drawn in a window of this logical size, in small
/// steps so that dragging an edge does not redraw at every pixel. A small
/// window shrinks them so that they fit. A large one only gives them more room.
/// `size` is what the person chose, and the smallest page still has to fit.
pub fn zoom(width: f64, height: f64, size: f64) -> f64 {
    let fit = (width / PAGE.0).min(height / PAGE.1).clamp(0.8, 1.0);
    let room = (width / SMALLEST.0).min(height / SMALLEST.1).max(1.0);
    let zoom = (fit * size).clamp(0.6, room);
    (zoom * 40.0).floor() / 40.0
}

/// The sizes a person can choose from.
pub fn size(value: f64) -> f64 {
    if value.is_finite() {
        (value.clamp(0.8, 1.5) * 20.0).round() / 20.0
    } else {
        1.0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn area(width: f64, height: f64, scale: f64) -> Area {
        Area {
            x: 0.0,
            y: 0.0,
            width,
            height: height - 48.0 * scale,
            scale,
        }
    }

    #[test]
    fn a_first_window_fits_every_common_laptop() {
        for (width, height) in [
            (1366.0, 768.0),
            (1536.0, 864.0),
            (1920.0, 1080.0),
            (2560.0, 1600.0),
        ] {
            for scale in [1.0, 1.25, 1.5, 1.75, 2.0] {
                let area = area(width, height, scale);
                let place = first(&area);
                assert!(place.x >= 0.0 && place.y >= 0.0, "{width} {height} {scale}");
                assert!(place.width <= area.width && place.height <= area.height);
                let logical = (place.width / scale, place.height / scale);
                let page = {
                    let zoom = zoom(logical.0, logical.1, 1.0);
                    (logical.0 / zoom, logical.1 / zoom)
                };
                if height / scale >= 512.0 {
                    assert!(
                        page.0 >= 790.0 && page.1 >= 515.0,
                        "{width} {scale} {page:?}"
                    );
                }
            }
        }
    }

    #[test]
    fn the_window_returns_to_where_it_was() {
        let screens = [area(1920.0, 1080.0, 1.25)];
        let last = Place {
            x: 300.0,
            y: 100.0,
            width: 1300.0,
            height: 800.0,
            maximized: true,
        };
        assert_eq!(again(Some(last), &screens), Some(last));
        assert_eq!(again(None, &screens), Some(first(&screens[0])));
        assert_eq!(again(Some(last), &[]), None);
    }

    #[test]
    fn a_window_from_another_display_comes_back_whole() {
        let screens = [area(1366.0, 768.0, 1.0)];
        for last in [
            Place {
                x: 3000.0,
                y: 40.0,
                width: 1900.0,
                height: 1000.0,
                maximized: false,
            },
            Place {
                x: -400.0,
                y: 500.0,
                width: 1300.0,
                height: 700.0,
                maximized: false,
            },
        ] {
            let place = again(Some(last), &screens).unwrap();
            assert!(place.x >= 0.0 && place.x + place.width <= 1366.0);
            assert!(place.y >= 0.0 && place.y + place.height <= 720.0);
        }
        let broken = Place {
            x: f64::NAN,
            y: 0.0,
            width: 900.0,
            height: 600.0,
            maximized: false,
        };
        assert_eq!(again(Some(broken), &screens), Some(first(&screens[0])));
    }

    #[test]
    fn contents_shrink_to_fit_but_never_grow_by_themselves() {
        for (width, height) in [
            (1000.0, 640.0),
            (1280.0, 720.0),
            (1536.0, 816.0),
            (1920.0, 1032.0),
            (3840.0, 2100.0),
        ] {
            assert_eq!(zoom(width, height, 1.0), 1.0, "{width} {height}");
        }
        assert_eq!(zoom(640.0, 420.0, 1.0), 0.8);
        assert_eq!(zoom(1092.0, 624.0, 1.0), 0.975);
    }

    #[test]
    fn a_chosen_size_leaves_room_for_the_smallest_page() {
        assert_eq!(zoom(1920.0, 1032.0, 1.25), 1.25);
        assert_eq!(zoom(1920.0, 1032.0, 0.8), 0.8);
        for (width, height) in [(640.0, 420.0), (900.0, 560.0), (1366.0, 720.0)] {
            for step in 16..=30 {
                let zoom = zoom(width, height, size(step as f64 / 20.0));
                assert!(
                    zoom <= 1.0 || width / zoom >= SMALLEST.0 && height / zoom >= SMALLEST.1,
                    "{width} {height} {zoom}"
                );
            }
        }
        assert_eq!(size(f64::NAN), 1.0);
        assert_eq!(size(9.0), 1.5);
        assert_eq!(size(1.1), 1.1);
    }
}
