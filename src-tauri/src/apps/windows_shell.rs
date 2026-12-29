//! The two shell features we need: the list behind the Start menu's
//! "All apps", and the icon Windows itself would draw for an item.

use super::InstalledApp;
use crate::shell::Com;
use std::mem::size_of;
use windows::{
    core::{Result, HSTRING, PWSTR},
    Win32::{
        Foundation::{E_FAIL, SIZE},
        Graphics::Gdi::*,
        System::Com::CoTaskMemFree,
        UI::Shell::*,
    },
};

fn take(text: PWSTR) -> String {
    unsafe {
        let s = text.to_string().unwrap_or_default();
        CoTaskMemFree(Some(text.0 as _));
        s
    }
}

pub fn installed() -> Result<Vec<InstalledApp>> {
    let _com = Com::new();
    let mut out = vec![];
    unsafe {
        let folder: IShellItem = SHGetKnownFolderItem(&FOLDERID_AppsFolder, KF_FLAG_DEFAULT, None)?;
        let items: IEnumShellItems = folder.BindToHandler(None, &BHID_EnumItems)?;
        loop {
            let mut next = [None];
            let mut got = 0;
            if items.Next(&mut next, Some(&mut got)).is_err() || got == 0 {
                break;
            }
            let Some(item) = next[0].take() else { break };
            let (Ok(name), Ok(id)) =
                (item.GetDisplayName(SIGDN_NORMALDISPLAY), item.GetDisplayName(SIGDN_PARENTRELATIVEPARSING))
            else {
                continue;
            };
            out.push(InstalledApp { id: take(id), name: take(name) });
        }
    }
    Ok(out)
}

/// Width, height and straight-alpha RGBA pixels.
pub fn icon(path: &str, size: i32) -> Result<(u32, u32, Vec<u8>)> {
    let _com = Com::new();
    unsafe {
        let factory: IShellItemImageFactory = SHCreateItemFromParsingName(&HSTRING::from(path), None)?;
        let bitmap = factory.GetImage(SIZE { cx: size, cy: size }, SIIGBF_ICONONLY)?;
        let pixels = read(bitmap);
        let _ = DeleteObject(bitmap.into());
        pixels
    }
}

unsafe fn read(bitmap: HBITMAP) -> Result<(u32, u32, Vec<u8>)> {
    let mut b = BITMAP::default();
    if GetObjectW(bitmap.into(), size_of::<BITMAP>() as i32, Some(&mut b as *mut _ as _)) == 0 {
        return Err(E_FAIL.into());
    }
    let (w, h) = (b.bmWidth, b.bmHeight.abs());
    let mut info = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER {
            biSize: size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: w,
            biHeight: -h, // top row first
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB.0,
            ..Default::default()
        },
        ..Default::default()
    };
    let mut px = vec![0u8; (w * h * 4) as usize];
    let dc = GetDC(None);
    let rows = GetDIBits(dc, bitmap, 0, h as u32, Some(px.as_mut_ptr() as _), &mut info, DIB_RGB_COLORS);
    ReleaseDC(None, dc);
    if rows == 0 {
        return Err(E_FAIL.into());
    }
    // Windows gives BGRA with colour already multiplied by alpha. Very old
    // icons have no alpha at all and must not come out invisible.
    let opaque = px.chunks_exact(4).all(|p| p[3] == 0);
    for p in px.chunks_exact_mut(4) {
        p.swap(0, 2);
        if opaque {
            p[3] = 255;
        } else if p[3] > 0 && p[3] < 255 {
            for c in 0..3 {
                p[c] = ((p[c] as u32 * 255) / p[3] as u32).min(255) as u8;
            }
        }
    }
    Ok((w as u32, h as u32, px))
}
