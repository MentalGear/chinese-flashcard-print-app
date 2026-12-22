import { expect, test } from "bun:test"
import { dictionaryEntryFor, entriesFor, loadDictionary } from "../dictionary.ts"

test("entries sharing characters and reading: the card's own one is found", async () => {
    await loadDictionary()
    expect(entriesFor("药", "yào").length).toBe(2)
    const medicine = dictionaryEntryFor({ simp: "药", pinyin: "yào", english: "medicine; drug; substance used for a specific purpose (e.g. poisoning, explosion, fermenting); CL:種|种[zhǒng],服[fù],味[wèi]; to poison" })
    expect(medicine!.definitions[0]).toBe("medicine")
    const home = dictionaryEntryFor({ simp: "家", pinyin: "jiā", english: "home; family; (polite) my (sister, uncle etc); classifier for families or businesses; refers to the philosophical schools of pre-Han China (...)" })
    expect(home!.definitions[0]).toBe("home")
    // One entry: that one, whatever the card shows.
    expect(dictionaryEntryFor({ simp: "水", pinyin: "shuǐ", english: "anything" })!.simp).toBe("水")
}, 60000)
