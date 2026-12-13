import { FormControl, Heading, Select } from '@primer/react-brand/esm'
import { formatList } from '../../stats/format.ts'
import { reportIds, reportKinds, type ReportKind } from '../reportKinds.ts'
import { routeHref } from '../router.ts'
import { yearOptions } from '../years.ts'
import { CoverArt } from './ReportKindPicker.tsx'
import { Icon } from './icons.tsx'
import '../styles/other-flashbacks.css'

export function OtherFlashbacks({ current, year, onYearChange }: { current: ReportKind; year: number; onYearChange?: (year: number) => void }) {
  const years = yearOptions()
  const yearList = years.includes(year) ? years : [year, ...years]
  return (
    <section className="wr-container fb-more" aria-labelledby="fb-more-title">
      <Heading as="h2" size="3" id="fb-more-title">Explore another Flashback</Heading>
      <p>Pick a different way to rewind your year.</p>
      {onYearChange && (
        <FormControl id="other-flashbacks-year" className="fb-more__year">
          <FormControl.Label>Try another year</FormControl.Label>
          <Select size="medium" value={String(year)} onChange={(event) => onYearChange(Number(event.target.value))}>
            {yearList.map((item) => <Select.Option key={item} value={String(item)}>{item}</Select.Option>)}
          </Select>
        </FormControl>
      )}
      <div className="fb-more__grid">
        {reportIds.filter((id) => id !== current).map((id) => (
          <a key={id} className={`fb-kind fb-more__card fb-kind-scope--${id}`} data-kind={id}
            href={routeHref({ name: 'landing', kind: id, year })}>
            <span className="fb-kind__head">
              <span className="fb-kind__title">{reportKinds[id].label}</span>
              <Icon name="arrow-right" size={17} />
            </span>
            <CoverArt kind={id} />
            <span className="fb-kind__stats">{formatList(reportKinds[id].stats)}</span>
          </a>
        ))}
      </div>
    </section>
  )
}
