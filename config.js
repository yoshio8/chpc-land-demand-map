// =====================================================================
// STORY CONFIG — edit text, camera views, filters and charts here.
// =====================================================================
//
// Chapter options:
//   location: { center, zoom, pitch, bearing } camera view
//   color:    dot color beside the title (default: the program's color)
//   image / imageAlt / imageCaption: photo above the text
//   compareImages: { before, after, alt } before/after photos with a slider
//                  (use instead of image; imageCaption still works)
//   focus:    an address to circle on the map
//   districts: true to shade neighborhoods (NTAs) by total new units
//   zoning:   shade zoning from MapPLUTO: 'low' (single-family, two-family,
//             low-density multifamily), 'high' (medium and high-density
//             multifamily) or true (all five)
//   dots:     false to hide the building dots on this slide
//   legend:   false to hide the legend (and zoom buttons) on this slide
//   centerChart: true to show only the chart, large and centered, with the
//             slide title above it and description below (the text box is hidden)
//   wide:     true for a wider text box (like the overview)
//   more:     { label, page } a button that opens an HTML page (e.g. in
//             ./pages/) in an overlay over the map
//   takeover: true to center the box on a darkened screen, with no dots,
//             legend or chart (the slide takes priority over the map)
//   buttons:  [{ label, href }] link buttons (opens in a new tab; leave href
//             '' for "Coming soon"), or [{ label, explore: true }] to go to
//             the explorer
//
// filter (which points the map shows; all optional):
//   programs: ['421a', '485-X', '420c', 'Article XI', 'No Tax Incentive', 'Other']
//             (leave out to show every program)
//   minUnits / maxUnits: net new units (classanet) per building
//   minYear / maxYear:   permit year
//   any other data field, with one value or a list, e.g.
//     zone_group: ['R1', 'R2', 'R3'] or boro_name: 'Queens'
//
// chart (small chart, bottom right):
//   groupBy:   any property name, e.g. 'boro_name', 'zone_group', 'permityear',
//              'size_group', 'prog'
//   metric:    'units' (sum), 'perbuilding' (median units per building)
//              or 'lotarea' (median lot area)
//              (the Units / Per Building buttons only show for the first two)
//   title      (leave out for no title)
//   axisLabels: { x, y } labels along the bottom (x) and left (y) axes,
//              e.g. { x: 'Permit Year', y: 'New Units' }
//   filter:    chart different buildings than the map (same keys as filter)
//   top:       show only the N biggest bars, e.g. top: 5
//   highlight: group(s) drawn in color with their numbers, the rest muted:
//              'No Tax Incentive' or a list, ['421a', '485-X']
//   target:    { value, label } a dashed line across the chart at that value,
//              e.g. { value: 70000, label: 'Needed: 70,000 units a year' }
//
// featureChart (larger bottom-right chart instead of the small one,
// one bar per program):
//   title, note, programs, metric: 'units' or 'average'
//
// "Other" = UDAAP, Article IV, 420a, Other Senior Housing

var config = {
  accessToken: 'pk.eyJ1IjoieW9zaGlvajIiLCJhIjoiY212ems3enNwMDA2ZTJ6cHNlZjB2dWJtMyJ9.jWqxWy4zIygoA2tRhcnSkg',
  // Basemap. A Studio style works too, as long as it doesn't also contain
  // the points layer (or you'll see them twice).
  // Mapbox Standard, default theme at night. To go back to the old dark
  // basemap: style: 'mapbox://styles/mapbox/dark-v11' (styleConfig is then
  // ignored).
  style: 'mapbox://styles/mapbox/standard',
  // Standard's settings: theme 'default' / 'faded' / 'monochrome',
  // lightPreset 'day' / 'dusk' / 'dawn' / 'night'.
  // Labels are off here because Standard would show them outside the city
  // too; the story draws place names inside NYC itself.
  styleConfig: { theme: 'default', lightPreset: 'night', show3dObjects: false,
    showPointOfInterestLabels: false, showPlaceLabels: false, showTransitLabels: false,
    showRoadLabels: false },
  // Standard only: colors for the area outside the city, where roads and
  // labels are hidden (picked to match Standard's own land and water).
  // Set outsideLandColor to '' to show everything outside the city again.
  outsideLandColor: '#18263c',
  outsideWaterColor: '#000e29',
  // Outline of the city along its shoreline (merged from the community
  // districts). cityOutline is its color; set to '' to remove it.
  cityOutline: '#8fa3bf',
  cityOutlineUrl: './data/nyc-shoreline.geojson',
  dataUrl: './data/nc_prod.geojson',
  // Subway lines and stations under the points. Set to '' to hide them.
  subwayRoutesUrl: './data/nyc-subway-routes.geojson',
  subwayStopsUrl: './data/nyc-subway-stops.geojson',
  // Shorter names shown in charts (data name: chart name).
  shortNames: {
    'Long Island City-Hunters Point': 'Long Island City',
    'Downtown Brooklyn-DUMBO-Boerum Hill': 'Downtown Brooklyn'
  },
  // Neighborhoods (2020 NTAs) shaded by total new units, matched to the
  // buildings by nta2020. Readers can switch it on under "Map layers" in the
  // explorer; add districts: true to a chapter to show it on that slide.
  // Set to '' to remove it.
  districtsUrl: './data/2020_Neighborhood_Tabulation_Areas_(NTAs)_20261216.geojson',
  // Zoning in five buckets, built from MapPLUTO 26v3 (each lot's ZoneDist1;
  // parks and cemeteries left out):
  //   Single-family: R1, R2
  //   Two-family: R3-1, R3X, R3A, R4A, R4B, R5A, C3A
  //   Low-density multifamily: R3-2, R4, R4-1, R5, R5B, R5D, C3, C4-1
  //   Medium-density multifamily: all R6, R7, R8
  //   High-density multifamily: all R9, R10 (and R11, R12)
  // Mixed-use districts (e.g. M1-4/R6A) count by their R part.
  // Shown on slides with zoning: 'low' / 'high' / true; readers can also
  // switch it on under "Map layers" in the explorer. Set to '' to remove it.
  zoningUrl: './data/zoning-buckets.geojson',
  // City limits (borough boundaries, water areas included). Roads outside
  // them are hidden; the rest of the basemap looks as normal. Set to '' to
  // show roads outside the city again.
  outsideMaskUrl: './data/nyc-outside-mask.geojson',

  // Branding. headerLogo is the white logo that shrinks into the header as
  // you scroll; logo is the full-colour one in the footer. Set either to ''
  // to hide it.
  headerLogo: './assets/chpc-logo-white.png',
  logo: './assets/chpc-logo.png',
  logoAlt: 'CHPC — Citizens Housing & Planning Council, New York City',
  logoLink: 'https://chpcny.org',

  title: 'Land and Demand: Where Is Housing Built in NYC?',
  subtitle: 'Housing is built where it is financially feasible and where the zoning allows it. Tax incentives and subsidies work to close financial gaps and achieve affordability targets based on the price of land and local housing market, which varies by neighborhood.',
  byline: 'By Yoshi Omi-Jarrett',
  footer: 'Source: DCP Housing Database, HPD Affordable Housing Production, DCP PLUTO, DCP MapPLUTO 26v3, HPD 485-x Registrations, DOF Property Exemption Detail, HPD 421-a Registrations.',

  chapters: [
    {
      id: 'production',
      title: 'New York Isn\'t Building Enough Housing',
      description: 'Between 2014 and 2023, New York City permitted an average of about 27,000 new units of housing a year. <br><br> The City\'s Fair Housing Growth Strategy found that New York needs 700,000 new units over the next 10 years to meet current and future need, or about <b>70,000 units a year</b>. Even in the city\'s strongest years, production has fallen well short of that pace.',
      location: { center: [-73.94, 40.70], zoom: 9.9, pitch: 0, bearing: 0 },
      filter: {},
      // Only the chart, large and centered, over the map with no dots. The
      // title shows above the chart and the description below it.
      centerChart: true,
      dots: false,
      legend: false,
      // Years after 2023 are left out: buildings permitted recently are
      // mostly not finished or recorded in the data yet, so those years
      // look far lower than they really are. Change maxYear to include them.
      chart: { groupBy: 'permityear', metric: 'units',
        axisLabels: { x: 'Permit Year', y: 'New Units' },
        filter: { minYear: 2014, maxYear: 2023 },
        target: { value: 70000, label: 'Target: 70,000 units a year' } }
    },
   {
      id: 'low-density',
      title: 'Low Density Districts',
      description: 'New York City’s low-density districts contain 34% of existing housing, but account for less than <b>7%</b> of housing added since 2014. These districts build less housing per capita than Long Island, resulting in new housing being concentrated in only a few select neighborhoods. <br> <br> The City of Yes zoning changes in 2024 legalized ADUs and medium sized multifamily in some of these districts to increase housing production in these areas. ',
      dots: false,
      legend: false,
      chart: { groupBy: 'zone_group', metric: 'units', title: 'New Units by Zoning District' },
      zoning: 'low',
      color: '#8ecae6'
    },
    {
      id: 'small-homes',
      title: 'One and Two-Family Homes',
      description: 'Over half of new <i>buildings</i> (about 7,100) are one or two-family homes, but they add make less than 4% of all new <i> units</i> (10,700). Nearly all of these were built without a tax incentive, and they are concentrated in low-density neighborhoods in eastern Queens and Staten Island. <br> <br> The construction of these types of homes is not enough to keep up with the city\'s demand for housing.',
      location: { center: [-73.94, 40.70], zoom: 9.9, pitch: 0, bearing: 0 },
      filter: { minUnits: 1, maxUnits: 2 },
      chart: { groupBy: 'zone_group', metric: 'units', title: 'New Units by Zoning District' },
      zoning: 'low',
      color: '#8ecae6'
    },
    {
      id: 'qrs',
      title: 'Multifamily in Low-Density Districts: 652 East 213 Street, Bronx',
      description: 'This 27 unit building in the Bronx was built adjacent to similarly sized multifamily buildings that are nearly 100 years old. For decades, medium sized multifamily buildings like this were illegal to build until the 2024 City of Yes zoning changes re-legalized them. <br> <br> These new rules allow for the construction of buildings that are similar in size and shape to existing multifamily buildings, like here in the Bronx.',
      location: { center: [-73.86674, 40.87945], zoom: 12, pitch: 0, bearing: 0 },
      filter: { zone_group: ['R1', 'R2', 'R3', 'R4', 'R5'], minUnits: 3 },
      zoning: 'low',
      focus: '652 EAST 213 STREET',
      compareImages: {
        before: './assets/652e213_before.png',
        after: './assets/652e213_after.png',
        alt: 'Before and after construction of 652 East 213 Street, Bronx.'
      },
      imageAlt: 'Courtyard garden between mid-rise apartment buildings at 203 Newport Street',
      imageCaption: '',
    },
    {
      id: 'higher-density',
      title: 'Medium and High Density Districts',
      description: 'New York City\’s medium and high-density districts account for more than 91% of new housing built since 2014. These zoning in these neighborhoods allow for them to grow along with the city\’s population, although the type of new housing varies by location.<br> <br>These districts are most concentrated in Manhattan, Brooklyn and the Bronx. In Queens, these districts are only zoned directly adjacent to rail transit, and in Staten Island, high density zoning is nearly absent, reducing the ability to expand access to housing in alignment with a growing population.',
      location: { center: [-73.94, 40.70], zoom: 9.9, pitch: 0, bearing: 0 },
      dots: false,
      chart: { groupBy: 'zone_group', metric: 'units', title: 'New Units by Zoning District' },
      zoning: 'high'
    },
    {
      id: 'all-multifamily',
      title: 'Multifamily Housing',
      description: 'New multifamily housing can be split into three main groups: <br> <br><b>Subsidized Housing </b><br>Income-restricted, rent stabilized housing is built in neighborhoods with cheaper land where government subsidy makes development financially feasible, or on city-owned land. <br> <br><b>Mixed-Income Housing </b> <br>Mixed-Income housing built with tax incentives makes up 60% of all new housing since 2014. It is built in neighborhoods where the market rents can be achieved. <br> <br><b>Other Housing</b><br>Some multifamily housing is built without tax incentives or government subsidy, but this type of housing tends to be built as expensive condos in the most expensive neighborhoods. This category also can include luxury rental projects, or shelter projects with city contracts.',
      location: { center: [-73.94, 40.70], zoom: 9.9, pitch: 0, bearing: 0 },
      filter: { minUnits: 3 },
      wide: true,
      chart: { groupBy: 'prog', metric: 'units', title: 'Multifamily Buildings by Affordability Program' }
    },
    {
      id: '100%-affordable',
      title: 'Fully Subsidized Affordable Housing Requires Cheap Land',
      description: 'New York City subsidizes large affordable housing projects through the Article XI and 420-c tax incentive programs. These programs support housing projects that require at least two-thirds, and often 100% of units to be income-restricted and affordable by completely or partially exempting property taxes for up to 60 years. <br> <br> These projects are mostly built in neighborhoods further from Manhattan where land is cheap but can also be built in more expensive areas on city owned land. These are the largest buildings on average, as developers are incentivized to get the most bang for their buck.',
      location: { center: [-73.94, 40.71], zoom: 10.2, pitch: 0, bearing: 0 },
      filter: { programs: ['420c', 'Article XI'] },
      chart: { groupBy: 'prog', metric: 'units', title: 'Multifamily Buildings by Affordability Program',
        filter: {},
        highlight: ['420c', 'Article XI']
      }
    },
    {
      id: 'newport',
      title: '100% Affordable Housing: 203 Newport Street, Brownsville',
      description: 'This 420-c building in Brownsville, Brooklyn added 174 units of affordable housing above a new light manufacturing space. Built on an existing industrial site, the project benefitted from low land costs as well as a range of generous government subsidies. <br> <br> Funding included a $16 Million state capital grant, $11.4 million in permanent tax-exempt bonds, $46 Million in equity from Federal Low-Income Housing Tax Credits, $16.9 Million in additional state subsidy, $6.5 Million through the Homeless Housing Assistance Program, $17.1 Million from NYC HPD, as well as additional funding for supporting housing services.',
      image: './assets/Bridge-2C.jpg.webp',
      imageAlt: 'Courtyard garden between mid-rise apartment buildings at 203 Newport Street',
      imageCaption: '',
      focus: '203 NEWPORT STREET',
      location: { center: [-73.91060, 40.65986], zoom: 14, pitch: 0, bearing: 0 },
      filter: { programs: ['420c', 'Article XI'] },
    },
    {
      id: 'hunts-point',
      title: 'Affordable Housing on City-Owned Land: 1-15 57 Avenue',
      description: 'In certain cases, low-income housing can be developed in areas with higher demand, but only when the cost of land is fully subsidized. <br> <br> Using the Article XI tax exemption, these buildings at Hunters Point in Long Island City were built on government-owned land and acquired for $3, making it possible for 75% of the units to be affordable.',
      image: './assets/GOTHAM-SOUTHTOWER-FP-PROJECT-2.png',
      imageAlt: 'The North Tower at Gotham Point in Long Island City.',
      imageCaption: '',
      focus: '1-15 57 AVENUE',
      location: { center: [-73.96030, 40.73973], zoom: 12, pitch: 0, bearing: 0 },
      filter: { programs: ['Article XI'] }
    },
    {
      id: 'mixed-income',
      title: 'Mixed-Income Housing Is Responsible for 60% of New Multifamily Since 2014',
      description: 'Mixed-income buildings make up the majority of the city\'s new multifamily housing. These programs have been used to build over 166,000 units of housing since 2014, more than half of all new production. <br><br> Buildings vary in size but are concentrated in the rapidly growing neighborhoods of waterfront Brooklyn and Queens, Manhattan\'s Hudson Yards, and the Bronx. In these areas, <b>the high cost of land can be offset by tax incentives</b>, allowing mixed-income development to pencil out. <br> <br> The 421-a tax exemption was the main incentive tool for this type of housing but was proceeded by the 485-X tax exemption in 2024. ',
      location: { center: [-73.94, 40.70], zoom: 9.9, pitch: 0, bearing: 0 },
      filter: { programs: ['421a', '485-X'] },
      chart: { groupBy: 'prog', metric: 'units', title: 'Multifamily Buildings by Affordability Program',
        filter: { },
        highlight: ['421a', '485-X']
       },
      wide: true,
      more: { label: 'History of 421-a', page: './pages/421a-history.html' }
    },
    {
      id: '325-kent',
      title: '421-a Has Been a Tool for Growth: 325 Kent Avenue',
      compareImages: {
        before: './assets/325-kent-before.png',
        after: './assets/325-kent-after.png',
        alt: 'Before and after construction of 325 Kent Avenue, Williamsburg, Brooklyn.'
      },
      description: 'Rezonings along the Brooklyn waterfront created opportunity for residential development of underutilized industrial land, like here at 325 Kent Avenue. Unlike the Hunters Point project, these buildings were constructed on expensive private land, necessitating the use of the 421-a tax exemption. In exchange for the tax break, developers set aside at least 25 percent of the units as affordable.<br> <br> You can learn more about the complexities of financing affordable housing HERE (link to Inside the Rent).',
      location: { center: [-73.96283, 40.71664], zoom: 13, pitch: 0, bearing: 0 },
      filter: { programs: ['421a'] },
      focus: '325 KENT AVENUE',
      chart: { groupBy: 'permityear', metric: 'units', title: '421-a Units by Permit Year' }
    },
    {
      id: '485x',
      title: 'The Future of Mixed-Income Housing',
      description: '485-x, 421-a\'s successor, has so far produced about 3,000 units of housing — although 17,000 units have been permitted. <br> <br> 485-x buildings are smaller on average, and are most concentrated in the Bronx. Its affordability and prevailing wage requirements are stricter, especially in the densest and most expensive neighborhoods, so fewer larger projects pencil out. <br> <br> The program is still new, but without legislative changes it is unlikely that 485-x meets the same rate of production as 421-a.',
      location: { center: [-73.94, 40.71], zoom: 10.2, pitch: 0, bearing: 0 },
      filter: { programs: ['485-X'] },
      // Larger chart, bottom right (replaces the small chart on this slide).
      featureChart: {
        title: 'Units per Building: 421-a vs 485-x',
        note: 'Average net new units per building, all permit years',
        programs: ['421a', '485-X'],
        metric: 'average'
      }
    },
    {
      id: 'no-incentive',
      title: 'Multifamily Buildings without Tax Incentives',
      description: 'The housing market doesn\'t always support the development of mixed-income or fully affordable rental housing. Most of the buildings not covered by tax incentives are too small to benefit or are built in neighborhoods where market rents are high enough to support market-rate development of expensive rentals or condos. <br> <br>  Manhattan is the only borough with a significant number of these larger non-incentive buildings, which makes sense given the high cost of land, and the strong demand for housing.',
      location: { center: [-73.94, 40.70], zoom: 9.9, pitch: 0, bearing: 0 },
      filter: { programs: ['No Tax Incentive'], minUnits: 3 },
      chart: { groupBy: 'prog', metric: 'units', title: 'Multifamily Units by Tax Incentive',
        filter: { minUnits: 3 }, highlight: 'No Tax Incentive' }
    },
    {
      id: '685-1st-ave',
      title: 'Most Buidlings without Tax Incentives are Expensive Condos or Rentals: 685 1st Avenue.',
      description: 'This 556 unit buidling on Murray Hill includes studio apartments currently renting for $4,400, two-bedroom apartments renting for $8,100, and one bedrooms that sold for over $1 Million. Projects like this are only possible in the most expensive neighborhoods, and they contain no affordable housing.',
      image: './assets/685_1stave_streeteasy.png',
      imageAlt: 'A $8,100 listing for a 2 bedroom apartment at 685 1st Avenue. Credit: Streeteasy.com',
      imageCaption: '',
      focus: '685 1 AVENUE',
      location: { center: [-73.97130, 40.74734], zoom: 14, pitch: 0, bearing: 0 },
      filter: { programs: ['No Tax Incentive'], minUnits: 3}
    },
    {
      id: 'neighborhoods',
      title: 'Not All Neighborhoods are Producing Their Fair Share',
      description: 'Most of the City\'s housing production is concentrated in a select few neighborhoods, due to the combination of high land prices, limited subsidy, and restrictive zoning. <br> <br> New York City\'s Fair Housing Growth Strategy determined that the city needs to build 700,000 new units of housing over the next 10 years to meet both the current and future need. But since 2014, the city has averaged only ~25,000 permitted units per year, signficantly below the required pace. <br> <br> The City of Yes for Housing Opportunity, passed in 2024, aimed to address zoning that has historically prevented housing and our research shows that development is beginning to take place in many of these medium density outer borough neighborhoods. <br> <br> The city must continue to use its zoning powers to legalize multifamily housing in neighborhoods citywide and push forward an improved tax incentive program to ensure we are building enough affordable housing.',
      location: { center: [-73.94, 40.70], zoom: 9.9, pitch: 0, bearing: 0 },
      filter: { minUnits: 3 },
      districts : true,
      dots: false,
      wide: true,
      chart: { groupBy: 'ntaname20', metric: 'units', title: 'Top 5 Neighborhoods by New Units', top: 5 }
    },
    {
      id: 'inside-the-rent',
      title: 'Explore the Financial Feasibility of Affordable Housing',
      description: 'Dig into the production data on the map, or meet the challege of building rental housing yourself with Inside the Rent, an game from CHPC.',
      location: { center: [-73.94, 40.70], zoom: 9.9, pitch: 0, bearing: 0 },
      takeover: true,
      buttons: [
        { label: 'Explore the map', explore: true },
        // Add the game's link to href when it's released; until then the
        // button reads "Coming soon" and can't be clicked.
        { label: 'Play Inside the Rent', href: 'https://chpcny.org/inside-the-rent-nyc/' }
      ]
    },
    {
      id: 'explore',
      title: 'Explore the data',
      description: 'Use the controls to filter by program and building size, and click any point for details.',
      location: { center: [-73.94, 40.70], zoom: 9.9, pitch: 0, bearing: 0 },
      explore: true,
      filter: {},
      chart: { groupBy: 'boro_name', metric: 'units', title: 'New units' }
    }
  ]
};
