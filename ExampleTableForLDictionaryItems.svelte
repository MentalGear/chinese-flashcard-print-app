<script lang="ts">
    import { Button } from '$lib/shadcn-components/ui/button/index.js'
    import * as Card from '$lib/shadcn-components/ui/card/index.js'

    import { onDestroy, onMount } from 'svelte'
    import * as Table from '$lib/shadcn-components/ui/table/index.js'
    import { Checkbox } from '$lib/shadcn-components/ui/checkbox/index.js'

    const chineseSigns = [
        {
            isImportSelected: true,
            sign: '鼠',
            pinyin: 'shǔ',
            english: 'Rat',
            details: {
                element: 'Water',
                years: '1924, 1936, 1948, 1960, 1972, 1984, 1996, 2008, 2020, 2032',
                traits: ['Quick-witted', 'Resourceful', 'Versatile', 'Kind'],
            },
        },
        {
            isImportSelected: true,
            sign: '牛',
            pinyin: 'niú long as well',
            english:
                'Ox ? long text even longer well well long text even longer well well',
            details: {
                element: 'Earth',
                years: '1925, 1937, 1949, 1961, 1973, 1985, 1997, 2009, 2021, 2033',
                traits: ['Diligent', 'Dependable', 'Strong', 'Determined'],
            },
        },
        {
            isImportSelected: true,
            sign: '虎',
            pinyin: 'hǔ',
            english: 'Tiger',
            details: {
                element: 'Wood',
                years: '1926, 1938, 1950, 1962, 1974, 1986, 1998, 2010, 2022, 2034',
                traits: ['Brave', 'Confident', 'Competitive', 'Unpredictable'],
            },
        },
        {
            isImportSelected: true,
            sign: '兔',
            pinyin: 'tù',
            english: 'Rabbit',
            details: {
                element: 'Wood',
                years: '1927, 1939, 1951, 1963, 1975, 1987, 1999, 2011, 2023, 2035',
                traits: ['Gentle', 'Quiet', 'Elegant', 'Alert'],
            },
        },
        {
            isImportSelected: true,
            sign: '龙',
            pinyin: 'lóng',
            english: 'Dragon',
            details: {
                element: 'Earth',
                years: '1928, 1940, 1952, 1964, 1976, 1988, 2000, 2012, 2024, 2036',
                traits: [
                    'Confident',
                    'Intelligent',
                    'Enthusiastic',
                    'Dominant',
                ],
            },
        },
        {
            isImportSelected: true,
            sign: '蛇',
            pinyin: 'shé',
            english: 'Snake',
            details: {
                element: 'Fire',
                years: '1929, 1941, 1953, 1965, 1977, 1989, 2001, 2013, 2025, 2037',
                traits: ['Enigmatic', 'Wise', 'Graceful', 'Private'],
            },
        },
        {
            isImportSelected: true,
            sign: '马',
            pinyin: 'mǎ',
            english: 'Horse',
            details: {
                element: 'Fire',
                years: '1930, 1942, 1954, 1966, 1978, 1990, 2002, 2014, 2026, 2038',
                traits: ['Animated', 'Active', 'Energetic', 'Free-spirited'],
            },
        },
    ]
</script>

<div class="flex max-w-md flex-col gap-4">
    <!-- Table -->

    <!-- Menu -->
    <Card.Root class="w-sm max-w-sm border-0">
        <Card.Header>
            <Card.Title class="text-center">Scan Results</Card.Title>
            <Card.Description class="text-center">
                Review the signs you want imported, <br />
                you may unselect unfit ones
            </Card.Description>
            <!-- <Card.Action>
            <Button variant="link">Sign Up</Button>
        </Card.Action> -->
        </Card.Header>

        <Card.Content class="px-1">
            <div class="flex flex-col gap-5">
                <!-- <div class="flex flex-col gap-2">
                    <p class="text-center text-sm opacity-50">
                        Review the signs, unselect those you don't want imported
                    </p>
                </div> -->

                <Table.Root>
                    <!-- <Table.Caption>Caption</Table.Caption> -->
                    <Table.Header class="opacity-50">
                        <Table.Row>
                            <Table.Head class="min-w-[50px]">
                                sign(sim.)
                            </Table.Head>
                            <Table.Head>english</Table.Head>
                            <Table.Head>pinyin</Table.Head>
                            <Table.Head>HSK</Table.Head>
                            <!-- <Table.Head class="text-right">Details</Table.Head> -->
                            <Table.Head class="w-auto text-right"
                                >import</Table.Head
                            >
                        </Table.Row>
                    </Table.Header>
                    <Table.Body>
                        {#each chineseSigns as chineseSign (chineseSign.english)}
                            <Table.Row
                                class="h-24 transition-opacity odd:bg-accent/0
                                {chineseSign.isImportSelected
                                    ? 'opacity-100'
                                    : 'opacity-50'}"
                            >
                                <Table.Cell class="pr-4 text-5xl font-light"
                                    >{chineseSign.sign}</Table.Cell
                                >
                                <Table.Cell class="whitespace-break-spaces">
                                    {chineseSign.english}
                                </Table.Cell>
                                <Table.Cell
                                    class="max-w-xs whitespace-break-spaces"
                                >
                                    {chineseSign.pinyin}
                                </Table.Cell>
                                <Table.Cell class="text-right"
                                    >{chineseSign?.hsk_difficulty ??
                                        '?'}</Table.Cell
                                >
                                <Table.Cell class="text-right">
                                    <Checkbox
                                        class="h-5 w-5"
                                        bind:checked={
                                            chineseSign.isImportSelected
                                        }
                                    />
                                </Table.Cell>
                            </Table.Row>
                        {/each}
                    </Table.Body>
                    <!-- <Table.Footer>
            <Table.Row>
                <Table.Cell colspan={3}>Total</Table.Cell>
                <Table.Cell class="text-right">$2,500.00</Table.Cell>
            </Table.Row>
        </Table.Footer> -->
                </Table.Root>

                -- display table or in table rows of those items<br />
                ---- not in hanzi lib<br />
                ---- those already imported
            </div>

            <!-- <form>
            <div class="flex flex-col gap-6">
                <div class="grid gap-2">
                    <Label for="email">Email</Label>
                    <Input
                        id="email"
                        type="email"
                        placeholder="m@example.com"
                        required
                    />
                </div>
                <div class="grid gap-2">
                    <div class="flex items-center">
                        <Label for="password">Password</Label>
                        <a
                            href="##"
                            class="ml-auto inline-block text-sm underline-offset-4 hover:underline"
                        >
                            Forgot your password?
                        </a>
                    </div>
                    <Input id="password" type="password" required />
                </div>
            </div>
        </form> -->
        </Card.Content>

        <Card.Footer class="flex place-content-center gap-4">
            <Button variant="default" size="lg" class="w-fit">
                Import Signs to my Library
            </Button>
            <Button variant="secondary" size="lg" class="w-fit">Cancel</Button>
        </Card.Footer>
    </Card.Root>

    <!-- TODO: use field group instead -->
    <!-- <FieldGroup>
        <Field>
            <FieldLabel for="email">Email</FieldLabel>
            <Input
                id="email"
                type="email"
                placeholder="m@example.com"
                required
            />
        </Field>
        <Field>
            <Button type="submit">Login</Button>
        </Field>
        <FieldSeparator>Or</FieldSeparator>
    </FieldGroup> -->
</div>
