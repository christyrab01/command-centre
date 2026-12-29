//! A small reader for Valve's text format: `"key" "value"` and `"key" { ... }`.

#[derive(Debug, PartialEq)]
pub enum Node {
    Text(String),
    Group(Vec<(String, Node)>),
}

impl Node {
    pub fn get(&self, key: &str) -> Option<&Node> {
        match self {
            Node::Group(items) => items.iter().find(|(k, _)| k.eq_ignore_ascii_case(key)).map(|(_, v)| v),
            Node::Text(_) => None,
        }
    }
    pub fn text(&self, key: &str) -> Option<&str> {
        match self.get(key)? {
            Node::Text(t) => Some(t),
            Node::Group(_) => None,
        }
    }
    pub fn groups(&self) -> impl Iterator<Item = &Node> {
        let items: &[(String, Node)] = match self {
            Node::Group(items) => items,
            Node::Text(_) => &[],
        };
        items.iter().map(|(_, v)| v).filter(|v| matches!(v, Node::Group(_)))
    }
}

pub fn parse(text: &str) -> Node {
    group(&mut text.chars().peekable(), 0)
}

type Chars<'a> = std::iter::Peekable<std::str::Chars<'a>>;

fn group(c: &mut Chars, depth: usize) -> Node {
    let mut items = vec![];
    let mut key: Option<String> = None;
    while let Some(ch) = c.next() {
        match ch {
            '"' => {
                let word = quoted(c);
                match key.take() {
                    None => key = Some(word),
                    Some(k) => items.push((k, Node::Text(word))),
                }
            }
            '{' if depth < 32 => {
                let inner = group(c, depth + 1);
                items.push((key.take().unwrap_or_default(), inner));
            }
            '}' => break,
            '/' if c.peek() == Some(&'/') => {
                c.by_ref().find(|x| *x == '\n');
            }
            _ => {}
        }
    }
    Node::Group(items)
}

fn quoted(c: &mut Chars) -> String {
    let mut out = String::new();
    while let Some(ch) = c.next() {
        match ch {
            '"' => break,
            '\\' => match c.next() {
                Some('n') => out.push('\n'),
                Some('t') => out.push('\t'),
                Some(x) => out.push(x),
                None => break,
            },
            x => out.push(x),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_nested_groups_and_escapes() {
        let v = parse("\"libraryfolders\"\n{\n\t\"0\"\n\t{\n\t\t\"path\"\t\t\"D:\\\\Steam Games\" // note\n\t\t\"apps\" { \"108600\" \"1\" }\n\t}\n}");
        let lib = v.get("LibraryFolders").unwrap().groups().next().unwrap();
        assert_eq!(lib.text("path"), Some("D:\\Steam Games"));
        assert_eq!(lib.get("apps").unwrap().text("108600"), Some("1"));
    }

    #[test]
    fn survives_nonsense() {
        assert_eq!(parse("}}}{{{\"").text("x"), None);
    }
}
