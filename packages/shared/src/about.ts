export type AboutMember = { name: string; role: string; github?: string; avatar: string };

const zhou = { name: '周示麟', github: 'Zhou-Shilin', avatar: '/img/team/Zhou-Shilin.png' };
const li = { name: '李任飞', github: 'lirenfei2021', avatar: '/img/team/lirenfei2021.png' };
const xu = { name: '许王熠宸', github: 'Blinstarr', avatar: '/img/team/Blinstarr.png' };
const yang = { name: '杨晨逍', github: 'williamyang45', avatar: '/img/team/williamyang45.png' };

export const aboutTeams: { year: string; members: AboutMember[] }[] = [
  {
    year: '2026–2027',
    members: [
      { ...zhou, role: 'Co-Founder' },
      { ...li, role: 'Co-Founder' },
      { ...xu, role: 'Founding Engineer' },
      { ...yang, role: 'Founding Engineer' },
      { name: '孙海博', role: 'Geospatial Engineer', avatar: '/img/team/sun-haibo.png' },
      { name: '郑智允', role: 'Full Stack Engineer', avatar: '/img/team/zheng-zhiyun.png' },
      { name: '李今希', role: 'Full Stack Engineer', avatar: '/img/team/li-jinxi.png' },
    ],
  },
  {
    year: '初创',
    members: [
      { name: '王勇量', role: 'Founder', github: 'wyl-b', avatar: '/img/team/wyl-b.png' },
      { ...li, role: 'Founding Engineer' },
      { ...zhou, role: 'Founding Engineer' },
      { ...xu, role: 'Founding Engineer' },
      { ...yang, role: 'Founding Engineer' },
    ],
  },
];
